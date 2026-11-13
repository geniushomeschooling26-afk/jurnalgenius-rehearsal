import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDraftPdf } from '../server/api/_lib/reportDraftPdf.js';
import { extractPdfUnicodePages } from './pdf-text-extract.mjs';

function snapshot(count) {
  return {
    reportType:'internal_preview',issuable:false,finalized:false,month:'2026-10',
    student:{name:'Siswa Fiktif QA-PRINT',level:'SD',isActive:true},
    profile:{nis:'QA-PRINT-001',className:'5'},
    activities:Array.from({length:count},(_,i)=>({
      date:'',session:'',subject:'IPA',teacher:'Guru',
      material:'Q028_'+String(i+1).padStart(3,'0'),
      academicNote:'',attendanceNote:'',attendance:'Hadir',
    })),
    counselor:{status:'verified',behaviorDescription:'Observasi fiktif',followUpPlan:'Saran fiktif'},
    journalEntryCounts:{Hadir:count,Izin:0,Sakit:0,Alpa:0},
    attitudes:{},
  };
}

test('M-028 PDF page boundaries 24/25/67/68/100: no missing or duplicated rows',()=>{
  for(const [count,expectedRows] of [
    [0,[0]],[1,[1]],[24,[24]],[25,[24,1]],
    [67,[24,43]],[68,[24,43,1]],[100,[24,43,33]],
  ]) {
    const pages=extractPdfUnicodePages(buildDraftPdf(snapshot(count)));
    assert.equal(pages.length,expectedRows.length,'unexpected page count for '+count);
    const seen=[];
    for(const [pageIndex,page] of pages.entries()){
      const labels=[...page.matchAll(/Q028_(\d{3})/g)].map(x=>Number(x[1]));
      assert.equal(labels.length,expectedRows[pageIndex],
        'missing/duplicated KBM in PDF '+count+' page '+(pageIndex+1));
      seen.push(...labels);
      assert.equal((page.match(/DRAF INTERNAL - TIDAK UNTUK ORANG TUA/g)||[]).length,1,
        'classification must repeat on PDF '+count+' page '+(pageIndex+1));
      if(pages.length>1)assert.ok(page.includes('Halaman '+(pageIndex+1)+' / '+pages.length),
        'PDF page numbering wrong for '+count);
      if(pageIndex===0){
        assert.match(page,/B\./);
        assert.match(page,/CATATAN KONSELOR/);
        assert.match(page,/Kepala Sekolah/);
      }else{
        assert.ok(!page.includes('Kepala Sekolah'), 'signature repeated on continuation page');
      }
    }
    assert.deepEqual(seen,Array.from({length:count},(_,i)=>i+1),
      'activity order changed in '+count+' KBM PDF');
  }
});

test('M-028 long narrative appendices retain boundaries, source, and page labels',()=>{
  const source=snapshot(100);
  source.activities[0].material='M028-MATERI-AWAL '+('materi sintetis panjang '.repeat(95))+' M028-MATERI-AKHIR';
  source.activities[99].academicNote='M028-CATATAN-AWAL '+('catatan sintetik '.repeat(90))+' M028-CATATAN-AKHIR';
  source.counselor.behaviorDescription='M028-KONSELOR-AWAL '+('observasi sintetik '.repeat(100))+' M028-KONSELOR-AKHIR';
  const pages=extractPdfUnicodePages(buildDraftPdf(source));
  assert.ok(pages.length>=4,'must have appendix pages after 100 KBM');
  const all=pages.join('\n');
  for(const marker of ['M028-MATERI-AWAL','M028-MATERI-AKHIR',
    'M028-CATATAN-AWAL','M028-CATATAN-AKHIR',
    'M028-KONSELOR-AWAL','M028-KONSELOR-AKHIR']){
    assert.ok(all.includes(marker),'appendix dropped '+marker);
  }
  assert.ok(pages[3].includes('LAMPIRAN - TEKS LENGKAP'),
    'fourth page should start the appendix, not extend the KBM table');
  for(let i=0;i<pages.length;i++){
    assert.ok(pages[i].includes('DRAF INTERNAL - TIDAK UNTUK ORANG TUA'));
    assert.ok(pages[i].includes('Halaman '+(i+1)+' / '+pages.length));
  }
});

test('M-028 private counselor drafts never leak through multi-page PDF appendix',()=>{
  const source=snapshot(68);
  source.counselor={
    status:'draft',behaviorDescription:'PRIVAT-M028 '+('catatan rahasia '.repeat(100)),
    followUpPlan:'JANGAN-TAMPILKAN-M028',
  };
  const all=extractPdfUnicodePages(buildDraftPdf(source)).join('\n');
  assert.ok(!all.includes('PRIVAT-M028'));
  assert.ok(!all.includes('JANGAN-TAMPILKAN-M028'));
});
