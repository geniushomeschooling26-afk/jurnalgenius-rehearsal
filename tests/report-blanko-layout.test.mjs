import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBlankoReportXlsx } from '../server/api/_lib/reportBlankoXlsx.js';

function unzipStored(bytes){
  let pos=0,parts=new Map();
  while(pos+30<=bytes.length&&bytes.readUInt32LE(pos)===0x04034b50){
    const len=bytes.readUInt32LE(pos+18),nameLen=bytes.readUInt16LE(pos+26),extra=bytes.readUInt16LE(pos+28);
    const name=bytes.toString('utf8',pos+30,pos+30+nameLen),start=pos+30+nameLen+extra;
    parts.set(name,bytes.subarray(start,start+len).toString('utf8'));
    pos=start+len;
  }
  return parts;
}
function fixture(rows=1){
  return {reportType:'internal_preview',finalized:false,issuable:false,month:'2026-10',
    student:{name:'Siswa Fiktif A M015',level:'SD',isActive:true},
    profile:{nis:'STG-M015-NIS-001',className:'Kelas Fiktif 5',
      birthPlace:'Kota Uji',birthDate:'2015-02-14',guardianName:'Wali Fiktif M015',
      guardianPhone:'0000000000',guardianAddress:'Alamat fiktif staging',program:'Program Uji Staging'},
    activities:Array.from({length:rows},(_,i)=>({
      date:'2026-10-06',subject:'Matematika Fiktif M015',teacher:'Pengajar Fiktif M015',
      material:'Latihan pecahan fiktif '+i,academicNote:'Mempelajari pecahan fiktif',attendance:'Hadir',
    })),
    journalEntryCounts:{Hadir:rows,Izin:0,Sakit:0,Alpa:0},
    attitudes:{kerajinan:'A',kesopanan:'B',kedisiplinan:'A',tanggungJawab:'B',toleransi:'A',komunikasi:'B'},
    counselor:{status:'verified',behaviorDescription:'Observasi revisi fiktif M015',followUpPlan:'Pendampingan revisi fiktif M015'},
  };
}
test('REPORT matches blanko B:P grid, title positions, merged rows and brand logo',()=>{
  const zip=unzipStored(buildBlankoReportXlsx(fixture()));
  const xml=zip.get('xl/worksheets/sheet1.xml');
  assert.ok(zip.get('xl/styles.xml').includes('<cellXfs count="233">'));
  assert.ok(zip.has('xl/media/brand.png'));
  assert.match(zip.get('xl/workbook.xml'),/<sheet name="REPORT"/);
  assert.doesNotMatch(zip.get('xl/workbook.xml'),/DATA SISWA|KBM|PSIKO|QUIP/);
  for(const merge of ['B2:N2','B3:N3','H19:M19','N19:P19','H39:M39','B56:P58','B60:P62','B83:P83'])
    assert.ok(xml.includes('mergeCell ref="'+merge+'"'),merge);
  for(const coordinate of ['B2','B6','E8','M8','B17','H18','N18','B43','G43','B54','C66','M66','F75'])
    assert.ok(xml.includes('r="'+coordinate+'"'),coordinate);
  for(const label of ['DATA SISWA','A. LAPORAN KEGIATAN BELAJAR MENGAJAR','B.','KEHADIRAN',
    'C. ASPEK SIKAP','D. CATATAN KONSELOR','DRAF INTERNAL - TIDAK UNTUK ORANG TUA',
    'Matematika Fiktif M015','Pengajar Fiktif M015'])
    assert.ok(xml.includes(label),'missing '+label);
  assert.doesNotMatch(xml,/<f>|<f\s/);
});
test('one worksheet contains all activities beyond blanko 21 rows without overlap',()=>{
  const zip=unzipStored(buildBlankoReportXlsx(fixture(45)));
  const sheet=zip.get('xl/worksheets/sheet1.xml');
  assert.equal((sheet.match(/<sheetData>/g)||[]).length,1);
  assert.equal((sheet.match(/Mempelajari pecahan fiktif/g)||[]).length,45);
  assert.ok(sheet.includes('mergeCell ref="H63:M63"'));
  assert.ok(sheet.includes('mergeCell ref="N63:P63"'));
  assert.ok(sheet.includes('r="B67"')); // moved B. KEHADIRAN header
  assert.ok(sheet.includes('r="B78"')); // moved D. CATATAN KONSELOR
});
test('long notes survive, all data cells are inline strings, no template secrets or signatures',()=>{
  const sample=fixture();
  sample.counselor.behaviorDescription='AWAL '+('catatan-perilaku '.repeat(90))+' AKHIR';
  sample.counselor.followUpPlan='REKOMENDASI '+('pertemuan '.repeat(85))+' SELESAI';
  sample.activities[0].material='=SUM(A1:A5) <this is literal text>';
  const zip=unzipStored(buildBlankoReportXlsx(sample));
  const sheet=zip.get('xl/worksheets/sheet1.xml');
  for(const x of ['AWAL','AKHIR','REKOMENDASI','SELESAI'])assert.ok(sheet.includes(x));
  assert.ok(sheet.includes('=SUM(A1:A5) &lt;this is literal text&gt;'));
  assert.ok(!sheet.includes('<f>')&&!sheet.includes('<f '));
  assert.ok(!sheet.includes('Astrid Helena')&&!sheet.includes('FATHIMAH FAYZA')&&!sheet.includes('MADE WAHYU'));
  assert.equal((zip.get('xl/workbook.xml').match(/<sheet name=/g)||[]).length,1);
});
test('non-internal reports cannot be exported through blanko formatter',()=>{
  assert.throws(()=>buildBlankoReportXlsx({...fixture(),issuable:true}),/DRAFT_EXPORT/);
  assert.throws(()=>buildBlankoReportXlsx({...fixture(),finalized:true}),/DRAFT_EXPORT/);
});

test('wrapped activity columns share vertical center while preserving blanko stripes',()=>{
  const rows=fixture(2);rows.activities[0].material='Teks materi yang harus tetap sejajar dengan mata pelajaran dan guru.';
  const xml=unzipStored(buildBlankoReportXlsx(rows)).get('xl/worksheets/sheet1.xml');
  // First (white) activity uses center-wrapped style IDs 229 and 230.
  assert.match(xml,/<c r="E19" s="229"/);
  assert.match(xml,/<c r="F19" s="229"/);
  assert.match(xml,/<c r="H19" s="230"/);
  assert.match(xml,/<c r="N19" s="230"/);
  // Second (blue) stripe retains its blue fill instead of adopting white styles.
  assert.match(xml,/<c r="E20" s="231"/);
  assert.match(xml,/<c r="F20" s="231"/);
  assert.match(xml,/<c r="H20" s="232"/);
  assert.match(xml,/<c r="N20" s="232"/);
});

test('normal blanko print area unchanged for 0, 1, and 21 activities',()=>{
  for(const count of [0,1,21]){
    const zip=unzipStored(buildBlankoReportXlsx(fixture(count)));
    const sheet=zip.get('xl/worksheets/sheet1.xml');
    const workbook=zip.get('xl/workbook.xml');
    assert.ok(workbook.includes("REPORT!$B$2:$P$84"),'blanko print range for '+count);
    assert.equal((sheet.match(/LAMPIRAN TEKS LENGKAP/g)||[]).length,0);
    assert.equal((sheet.match(/Mempelajari pecahan fiktif/g)||[]).length,count);
    assert.ok(sheet.includes('r="B43"'),'attendance stays at blanko position for '+count);
  }
});
test('22 and 100 KBM rows shift downstream sections without dropping any entries',()=>{
  for(const count of [22,100]){
    const zip=unzipStored(buildBlankoReportXlsx(fixture(count)));
    const sheet=zip.get('xl/worksheets/sheet1.xml');
    const displacement=count-21;
    const finalRow=84+displacement;
    assert.ok(zip.get('xl/workbook.xml').includes('REPORT!$B$2:$P$'+finalRow));
    assert.equal((sheet.match(/Mempelajari pecahan fiktif/g)||[]).length,count);
    assert.ok(sheet.includes('r="B'+(43+displacement)+'"'));
    assert.ok(sheet.includes('r="B'+(54+displacement)+'"'));
    assert.ok(sheet.includes('mergeCell ref="H'+(18+count)+':M'+(18+count)+'"'));
  }
});
test('very long counselor and KBM narratives survive without Excel cell truncation',()=>{
  const sample=fixture(1);
  const giant='MATERI_MULAI_'+('paragraf pelajaran dan observasi '.repeat(1300))+'_MATERI_SELESAI';
  const note='CATATAN_MULAI_'+('komunikasi positif '.repeat(280))+'_CATATAN_SELESAI';
  const counselor='DESKRIPSI_MULAI_'+('perilaku siswa berkembang '.repeat(90))+'_DESKRIPSI_SELESAI';
  sample.activities[0].material=giant;
  sample.activities[0].academicNote=note;
  sample.counselor.behaviorDescription=counselor;
  sample.counselor.followUpPlan='SARAN_MULAI_'+('pendampingan '.repeat(80))+'_SARAN_SELESAI';
  const zip=unzipStored(buildBlankoReportXlsx(sample));
  const sheet=zip.get('xl/worksheets/sheet1.xml');
  assert.ok(sheet.includes('LAMPIRAN TEKS LENGKAP - DRAF INTERNAL'));
  assert.ok(sheet.includes('KBM 1 MATERI'));
  assert.ok(sheet.includes('KBM 1 KETERANGAN'));
  assert.ok(sheet.includes('DESKRIPSI SIKAP KONSELOR'));
  for(const marker of ['MATERI_MULAI_','_MATERI_SELESAI','CATATAN_MULAI_',
    '_CATATAN_SELESAI','DESKRIPSI_MULAI_','_DESKRIPSI_SELESAI',
    'SARAN_MULAI_','_SARAN_SELESAI'])
    assert.ok(sheet.includes(marker),'lost narrative boundary '+marker);
  const chunks=[...sheet.matchAll(/<c r="B(\d+)" s="228" t="inlineStr"><is><t xml:space="preserve">([^<]*)<\/t><\/is><\/c>/g)];
  assert.ok(chunks.length>20,'long material must be split into many printable rows');
  assert.ok(chunks.every(([,row,text])=>text.length<=120),'continuation rows bounded to 120 chars');
  assert.doesNotMatch(sheet,/<f[ >]/);
  assert.equal((zip.get('xl/workbook.xml').match(/<sheet name=/g)||[]).length,1);
  assert.ok(zip.get('xl/workbook.xml').includes('REPORT!$B$2:$P$'));
});
test('one student archive export never inherits another students names or notes',()=>{
  const a=fixture();
  const b=fixture();
  b.student.name='Siswa Fiktif B M015';
  b.profile.guardianName='Wali Fiktif B';
  b.counselor.behaviorDescription='Observasi milik siswa B';
  const xlsxA=unzipStored(buildBlankoReportXlsx(a)).get('xl/worksheets/sheet1.xml');
  const xlsxB=unzipStored(buildBlankoReportXlsx(b)).get('xl/worksheets/sheet1.xml');
  for(const token of ['Siswa Fiktif B M015','Observasi milik siswa B','Wali Fiktif B'])
    assert.ok(!xlsxA.includes(token),'Student A leaked data from B');
  assert.ok(xlsxB.includes('Siswa Fiktif B M015'));
  assert.ok(xlsxB.includes('Observasi milik siswa B'));
  assert.ok(!xlsxB.includes('Siswa Fiktif A M015'));
});

test('M-053 submitted counselor notes enter REPORT, drafts and revision requests stay private',()=>{
  for(const status of ['draft','revision_requested','']){
    const sample=fixture();
    sample.counselor={status,behaviorDescription:'PRIVATE_M053_NOT_SUBMITTED',
      followUpPlan:'PRIVATE_M053_REVISIONS'};
    const sheet=unzipStored(buildBlankoReportXlsx(sample)).get('xl/worksheets/sheet1.xml');
    assert.ok(!sheet.includes('PRIVATE_M053_NOT_SUBMITTED'));
    assert.ok(!sheet.includes('PRIVATE_M053_REVISIONS'));
  }
  for(const status of ['submitted','verified']){
    const sample=fixture();
    sample.counselor={status,behaviorDescription:'M053_AUTOMATIC_DESCRIPTION',
      followUpPlan:'M053_AUTOMATIC_FOLLOWUP'};
    const sheet=unzipStored(buildBlankoReportXlsx(sample)).get('xl/worksheets/sheet1.xml');
    assert.ok(sheet.includes('M053_AUTOMATIC_DESCRIPTION'),'missing '+status);
    assert.ok(sheet.includes('M053_AUTOMATIC_FOLLOWUP'),'missing '+status);
    assert.ok(sheet.includes('DRAF INTERNAL - TIDAK UNTUK ORANG TUA'));
  }
});

test('every printed REPORT page is classified as an internal draft',()=>{
  for(const size of [0,22,100]){
    const sheet=unzipStored(buildBlankoReportXlsx(fixture(size)))
      .get('xl/worksheets/sheet1.xml');
    assert.match(sheet,/<headerFooter><oddFooter>&amp;C DRAF INTERNAL - TIDAK UNTUK ORANG TUA<\/oddFooter><\/headerFooter>/);
    assert.match(sheet,/fitToWidth="1" fitToHeight="0"/);
  }
});
