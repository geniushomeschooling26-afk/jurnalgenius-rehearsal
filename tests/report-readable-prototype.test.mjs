import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReadableDraftPdf } from '../server/api/_lib/reportReadableDraftPdf.js';
import { extractPdfUnicodePages } from './pdf-text-extract.mjs';
import { reportActivityRemark } from '../server/api/_lib/reportActivityRemark.js';

function fixture(count=24){
  return {
    reportType:'internal_preview',finalized:false,issuable:false,month:'2026-10',
    student:{name:'Siswa Fiktif M030',code:'M030',level:'SD',isActive:true},
    profile:{nis:'NIS-M030',className:'5',guardianName:'Wali Fiktif',
      guardianAddress:'Alamat fiktif saja',program:'Reguler',
      birthPlace:'Bogor',birthDate:'2016-01-01'},
    activities:Array.from({length:count},(_,i)=>({
      date:'2026-10-12',session:'Sesi '+(i+1),
      subject:'IPA Fiktif',teacher:'Guru Fiktif',
      attendance:'Hadir',
      material:'M030_MATERI_'+String(i+1).padStart(3,'0')+
        ' latihan dengan sumber catatan lengkap',
      attendanceNote:'catatan absensi sesi '+(i+1),
      academicNote:'M030_KETERANGAN_'+String(i+1).padStart(3,'0'),
    })),
    journalEntryCounts:{Hadir:count,Izin:0,Sakit:0,Alpa:0},
    attitudes:{kerajinan:'A',kesopanan:'B'},
    counselor:{status:'verified',behaviorDescription:'Sikap baik',followUpPlan:'Tindak lanjut fiktif'},
  };
}
const flatten=s=>s.replace(/\s+/g,'');
const extracted=bytes=>extractPdfUnicodePages(bytes).join('\n');

test('M-030 only accepts strictly internal, unissuable, non-finalized snapshots',()=>{
  const a=fixture(1);
  assert.throws(()=>buildReadableDraftPdf({...a,finalized:true}),/DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW/);
  assert.throws(()=>buildReadableDraftPdf({...a,issuable:true}),/DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW/);
  assert.throws(()=>buildReadableDraftPdf({...a,reportType:'official'}),/DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW/);
  assert.throws(()=>buildReadableDraftPdf({...a,reportType:undefined}),/DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW/);
});

test('M-030 increases prototype font size >=8.5pt, repeats draft footer and numbering',()=>{
  for(const n of [0,1,24,25,67,68,100]){
    const binary=buildReadableDraftPdf(fixture(n));
    assert.ok(binary.subarray(0,8).toString().startsWith('%PDF-1.4'));
    const raw=binary.toString('latin1');
    const placements=[...raw.matchAll(/BT \/F[12] ([0-9.]+) Tf /g)].map(x=>Number(x[1]));
    assert.ok(placements.length>10);
    assert.ok(placements.every(pt=>pt>=8.5),'tiny glyph font in '+n+'-activity prototype');
    const pages=extractPdfUnicodePages(binary);
    assert.ok(pages.length>=1);
    for(const [i,page] of pages.entries()){
      assert.ok(page.includes('DRAF INTERNAL - TIDAK UNTUK ORANG TUA'),
        'confidentiality footer missing on page '+(i+1));
      assert.ok(page.includes('Halaman '+(i+1)+' / '+pages.length),
        'incorrect page number on '+(i+1));
    }
    const material=flatten(pages.join('\n'));
    for(let i=1;i<=n;i++){
      const mark='M030_MATERI_'+String(i).padStart(3,'0');
      assert.equal(material.split(mark).length-1,1,'activity missing or duplicated: '+mark);
    }
  }
});

test('M-030 long narratives and both kinds of notes survive without truncation',()=>{
  const src=fixture(2);
  src.activities[0].subject='Bahasa Indonesia – Étika';
  src.activities[0].teacher='Bu Renée';
  src.activities[0].material='M030_START '+('uraian panjang café dan résumé '.repeat(190))+' M030_END';
  src.activities[0].academicNote='Sumber akademik '+('beragam '.repeat(160))+' M030_AKADEMIK_END';
  src.activities[0].attendanceNote='Sumber absensi '+('sah '.repeat(150))+' M030_ABSENSI_END';
  src.counselor.behaviorDescription='M030_CONS_START '+('evaluasi valid '.repeat(140))+' M030_CONS_END';
  const pages=extractPdfUnicodePages(buildReadableDraftPdf(src));
  assert.ok(pages.length>2);
  // Headers/footers may interrupt a continuous source paragraph at page
  // boundaries. Remove only the known, repeated page furniture first.
  const body=pages.flatMap(page=>page.split('\n').filter(line=>
    !/^(GENIUS HOMESCHOOLING|LAPORAN SISWA —|PROTOTIPE DRAF INTERNAL|DRAF INTERNAL -|Halaman \d+ \/ )/.test(line)
  )).join('\n');
  const full=flatten(body);
  for(const activity of src.activities){
    for(const original of [activity.material,reportActivityRemark(activity)]){
      assert.ok(full.includes(flatten(original)), 'source narrative altered/lost');
    }
  }
  for(const value of [src.counselor.behaviorDescription,src.counselor.followUpPlan,
    src.student.name,src.profile.guardianName,src.activities[0].subject,src.activities[0].teacher]){
    assert.ok(full.includes(flatten(value)),'Unicode or source lost '+value.slice(0,24));
  }
  assert.ok(!full.includes('...'),'prototype must not introduce text ellipses');
});

test('M-053 readable PDF excludes unsubmitted counselor drafts across many pages',()=>{
  for(const status of ['draft','revision_requested',undefined]){
    const src=fixture(68);
    src.counselor={status,
      behaviorDescription:'M030_DO_NOT_LEAK_'+status+' '+('rahasia '.repeat(150)),
      followUpPlan:'M030_SECRET_FOLLOWUP'};
    const content=extracted(buildReadableDraftPdf(src));
    assert.ok(!content.includes('M030_DO_NOT_LEAK'));
    assert.ok(!content.includes('M030_SECRET_FOLLOWUP'));
    assert.ok(content.includes('M030_MATERI_068'));
  }
});

test('M-053 readable PDF includes submitted counselor notes without admin verification',()=>{
  const src=fixture(68);
  src.counselor={status:'submitted',behaviorDescription:'M053_INCLUDED_BEHAVIOR',
    followUpPlan:'M053_INCLUDED_FOLLOWUP'};
  const content=extracted(buildReadableDraftPdf(src));
  assert.ok(content.includes('M053_INCLUDED_BEHAVIOR'));
  assert.ok(content.includes('M053_INCLUDED_FOLLOWUP'));
  assert.ok(content.includes('DRAF INTERNAL'));
});
test('M-030 leaves signer names/signatures blank and reuses all school role labels',()=>{
  const pdf=buildReadableDraftPdf(fixture(1));
  const text=extracted(pdf);
  for(const term of ['Konselor','Wali Kelas','Kepala Sekolah','DRAF INTERNAL',
    'PROTOTIPE DRAF INTERNAL','Ruang paraf'])assert.ok(text.includes(term),term);
  assert.ok(!text.includes('Ditandatangani oleh'),'signed-like wording is forbidden');
});
