import { extractPdfUnicodeText } from './pdf-text-extract.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactWorksheet } from '../server/api/_lib/reportCompactXlsxLayout.js';
import { buildDraftXlsx } from '../server/api/_lib/reportDraftXlsx.js';
import { buildDraftPdf } from '../server/api/_lib/reportDraftPdf.js';

function fixture(n=12){
  return {
    reportType:'internal_preview',issuable:false,finalized:false,
    month:'2026-10',
    student:{id:'20000000-0000-4000-8000-000000000011',name:'Siswa Contoh',level:'SD',code:'ST-11'},
    profile:{nis:'NIS-01',className:'5',birthPlace:'Bogor',birthDate:'2015-03-02',
      program:'Reguler',guardianName:'Wali Demo',guardianPhone:'080000',
      guardianAddress:'Jalan Contoh',registeredOn:'2026-01-02'},
    attitudes:{kerajinan:'A',kesopanan:'',kedisiplinan:'B',tanggungJawab:'B',toleransi:'A',komunikasi:'A'},
    counselor:{status:'verified',behaviorDescription:'Observasi terverifikasi',followUpPlan:'Pendampingan'},
    activities:Array.from({length:n},(_,i)=>({
      journalId:'j'+i,date:'2026-10-03',subject:'Matematika',teacher:'Guru',
      material:i===0?'Latihan =SUM(A1:A4) & <tag>':''+i,
      attendance:i?'Sakit':'Hadir',attendanceNote:'Observasi siswa',
    })),
    journalEntryCounts:{Hadir:1,Izin:0,Sakit:Math.max(n-1,0),Alpa:0},
    missing:[],warnings:['Skala sikap belum disahkan'],
  };
}
function unzipStored(buffer){
  let offset=0;const parts=new Map();
  while(offset+30<=buffer.length&&buffer.readUInt32LE(offset)===0x04034b50){
    const flags=buffer.readUInt16LE(offset+6),method=buffer.readUInt16LE(offset+8);
    const len=buffer.readUInt32LE(offset+18);
    const sizeName=buffer.readUInt16LE(offset+26),extra=buffer.readUInt16LE(offset+28);
    assert.equal(flags,0);assert.equal(method,0);
    const name=buffer.toString('utf8',offset+30,offset+30+sizeName);
    const from=offset+30+sizeName+extra;
    parts.set(name,buffer.toString('utf8',from,from+len));
    offset=from+len;
  }
  return parts;
}
test('single worksheet follows reference DATA SISWA, A KBM, B/C and D order',()=>{
  const layout=compactWorksheet(fixture());
  const summary=layout.rows.flat().map(c=>typeof c==='object'?c?.v:String(c||'')).join('\n');
  for(const title of ['DATA SISWA','A. LAPORAN KEGIATAN BELAJAR MENGAJAR',
    'B. KEHADIRAN','C. ASPEK SIKAP','D. CATATAN KONSELOR',
    'Konselor','Wali Kelas','Kepala Sekolah'])assert.ok(summary.includes(title));
  assert.ok(summary.indexOf('A. LAPORAN')<summary.indexOf('B. KEHADIRAN'));
  assert.ok(summary.indexOf('B. KEHADIRAN')<summary.indexOf('D. CATATAN'));
  assert.doesNotMatch(summary,/STATUS KELENGKAPAN|CATATAN KEBIJAKAN|CHECKLIST/);
  assert.ok(layout.merges.includes('A1:G1'));
});
test('all KBM activity rows stay in one report worksheet',()=>{
  const data=fixture(42),layout=compactWorksheet(data);
  const summary=layout.rows.flat().filter(x=>x?.v==='Latihan =SUM(A1:A4) & <tag>').length;
  assert.equal(summary,1);
  assert.equal(layout.rows.filter(row=>row.some(cell=>cell?.v==='Observasi siswa')).length,42);
});
test('OOXML has one worksheet, portrait print layout and no executable formulas',()=>{
  const archive=unzipStored(buildDraftXlsx(fixture()));
  const summary=archive.get('xl/worksheets/sheet1.xml');
  const style=archive.get('xl/styles.xml');
  assert.equal(archive.has('xl/worksheets/sheet2.xml'),false);
  assert.match(summary,/<mergeCells count="\d+">/);
  for(const label of ['A. LAPORAN','B.','KEHADIRAN','C. ASPEK SIKAP','D. CATATAN KONSELOR'])
    assert.ok(summary.includes(label));
  assert.match(summary,/DRAF INTERNAL/);
  assert.match(summary,/&amp; &lt;tag&gt;/);
  assert.match(summary,/t="inlineStr"/);
  assert.doesNotMatch(summary,/<f[ >]/);
  assert.match(style,/<cellXfs count="233">/);
  assert.match(archive.get("xl/workbook.xml"),/<sheet name="REPORT"/);
  assert.match(summary,/mergeCell ref="H19:M19"/);
  assert.match(summary,/mergeCell ref="N19:P19"/);
  assert.match(summary,/orientation="portrait"/);
});
test('PDF repeats internal classification and page numbers on all pages',()=>{
  const bytes=buildDraftPdf(fixture(240));
  const str=extractPdfUnicodeText(bytes);
  const pageHeaders=str.match(/DRAF INTERNAL - TIDAK UNTUK ORANG TUA/g)||[];
  const pdfPages=bytes.toString('latin1').match(/\/Type \/Page /g)||[];
  assert.ok(pdfPages.length>2);
  assert.equal(pageHeaders.length,pdfPages.length,'Unicode preview: '+JSON.stringify(str.slice(-650))+' / first: '+JSON.stringify(str.slice(0,380)));
  assert.match(str,/Halaman 1 \/ /);
  assert.match(str,/Kepala Sekolah/);
});
test('finalized flag blocks both draft export formats even if issuable stays false',()=>{
  const f={...fixture(),finalized:true};
  assert.throws(()=>buildDraftXlsx(f));
  assert.throws(()=>buildDraftPdf(f));
});
