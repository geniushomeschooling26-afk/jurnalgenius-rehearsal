import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDraftXlsx } from '../server/api/_lib/reportDraftXlsx.js';
import { buildDraftPdf } from '../server/api/_lib/reportDraftPdf.js';
import { extractPdfUnicodeText } from './pdf-text-extract.mjs';
import { snapshotDigest } from '../server/api/_lib/studentReportDraftArchives.js';
import { resolveApiRoute } from '../server/api/router.js';

export function fixture() {
  return {
    reportType:'internal_preview',finalized:false,issuable:false,month:'2026-10',
    student:{id:'20000000-0000-4000-8000-000000000022',name:'Siswa Fiktif',code:'SD22',level:'SD'},
    profile:{nis:'Demo-22',className:'5',guardianName:'Wali Fiktif'},
    attitudes:{kerajinan:'B',kesopanan:'A',kedisiplinan:''},
    counselor:{behaviorDescription:'Observasi',followUpPlan:'Tindak lanjut',status:'verified'},
    activities:[{date:'2026-10-02',subject:'Matematika',teacher:'Guru',material:'Bilangan & Pecahan',
      attendance:'Hadir',academicNote:'Baik'}],
    journalEntryCounts:{Hadir:1,Izin:0,Sakit:0,Alpa:0},
    missing:['Tanda tangan belum tersedia'],
    warnings:['Pratinjau internal, tidak untuk orang tua'],
  };
}
test('archive routes are registered',()=>{
  assert.ok(resolveApiRoute('admin/report-draft-archives')?.handler);
  assert.ok(resolveApiRoute('admin/report-draft-archives/30000000-0000-4000-8000-000000000022')?.handler);
  assert.ok(resolveApiRoute('admin/report-draft-archives/30000000-0000-4000-8000-000000000022/export')?.handler);
});
test('xlsx contains valid ZIP and Excel parts, only string cells',()=>{
  const bytes=buildDraftXlsx(fixture());
  assert.equal(bytes.subarray(0,4).toString('hex'),'504b0304');
  assert.ok(bytes.includes(Buffer.from('[Content_Types].xml')));
  assert.ok(bytes.includes(Buffer.from('xl/workbook.xml')));
  assert.ok(bytes.includes(Buffer.from('DRAF INTERNAL')));
  assert.ok(bytes.includes(Buffer.from('&amp; Pecahan')));
  assert.equal(bytes.includes(Buffer.from('<f>')),false);
});
test('pdf is a paginated internally marked PDF',()=>{
  const source=fixture();
  source.activities=Array.from({length:220},(_,i)=>({
    date:'2026-10-01',subject:'IPA',teacher:'Pengajar',
    material:'Bab materi '+i,attendance:'Hadir',
  }));
  const bytes=buildDraftPdf(source);
  assert.ok(bytes.toString('latin1',0,8).startsWith('%PDF-1.4'));
  assert.ok(extractPdfUnicodeText(bytes).includes('DRAF INTERNAL'));
  assert.ok(bytes.includes(Buffer.from('%%EOF')));
  assert.ok((bytes.toString('latin1').match(/\/Type \/Page /g)||[]).length>1);
});
test('finalized reports are not allowed in draft formatters',()=>{
  assert.throws(()=>buildDraftXlsx({...fixture(),issuable:true}));
  assert.throws(()=>buildDraftPdf({...fixture(),issuable:true}));
});
test('snapshot hash is deterministic despite object key order',()=>{
  assert.equal(snapshotDigest({a:1,b:2}),snapshotDigest({b:2,a:1}));
  assert.notEqual(snapshotDigest(fixture()),snapshotDigest({...fixture(),month:'2026-11'}));
});

test('normal 24-row internal PDF remains a single compact page',()=>{
  const sample=fixture();
  sample.activities=Array.from({length:24},(_,i)=>({
    date:'2026-10-03',subject:'IPA',teacher:'Guru',
    material:'Materi singkat '+i,attendanceNote:'Baik',
  }));
  const pdfBytes=buildDraftPdf(sample);
  const pdfRaw=pdfBytes.toString('latin1');
  const pdf=extractPdfUnicodeText(pdfBytes);
  assert.equal((pdfRaw.match(/\/Type \/Page /g)||[]).length,1);
  assert.doesNotMatch(pdf,/LAMPIRAN - TEKS LENGKAP/);
});
test('long verified counselor notes and activity material survive PDF export in full appendix',()=>{
  const sample=fixture();
  sample.activities[0].material='MATERI_AWAL '+('materi-pembelajaran '.repeat(90))+'MATERI_AKHIR';
  sample.activities[0].attendanceNote='KETERANGAN_AWAL '+('observasi-lanjutan '.repeat(80))+'KETERANGAN_AKHIR';
  sample.counselor.behaviorDescription='DESKRIPSI_AWAL '+('perilaku-teramati '.repeat(180))+'DESKRIPSI_AKHIR';
  sample.counselor.followUpPlan='SARAN_AWAL '+('tindak-lanjut '.repeat(160))+'SARAN_AKHIR';
  const textBytes=buildDraftPdf(sample);
  const textRaw=textBytes.toString('latin1');
  const text=extractPdfUnicodeText(textBytes);
  const pages=(textRaw.match(/\/Type \/Page /g)||[]).length;
  assert.ok(pages>=3,'longer narrative must produce one or more appendix pages');
  for(const suffix of ['MATERI_AWAL','MATERI_AKHIR','KETERANGAN_AWAL','KETERANGAN_AKHIR',
    'DESKRIPSI_AWAL','DESKRIPSI_AKHIR','SARAN_AWAL','SARAN_AKHIR'])
    assert.ok(text.includes(suffix),'not silently clipped: '+suffix);
  assert.match(text,/LAMPIRAN - TEKS LENGKAP/);
  assert.equal((text.match(/DRAF INTERNAL - TIDAK UNTUK ORANG TUA/g)||[]).length,pages);
});

test('one Keterangan column preserves two distinct source notes in PDF and XLSX',()=>{
  const sample=fixture();
  sample.activities[0].attendanceNote='CATATAN_ABSENSI_KHUSUS';
  sample.activities[0].academicNote='CATATAN_AKADEMIK_KHUSUS';
  const xlsx=buildDraftXlsx(sample).toString('utf8');
  const pdfBytes=buildDraftPdf(sample);
  const pdfRaw=pdfBytes.toString('latin1');
  const pdf=extractPdfUnicodeText(pdfBytes);
  for(const marker of ['CATATAN_ABSENSI_KHUSUS','CATATAN_AKADEMIK_KHUSUS']){
    assert.ok(xlsx.includes(marker),'XLSX dropped '+marker);
    assert.ok(pdf.includes(marker),'PDF dropped '+marker);
  }
  assert.ok(xlsx.includes('Absensi:'));
  assert.ok(xlsx.includes('Akademik:'));
  assert.equal(xlsx.includes('<f>'),false);
});
test('long verified counselor text remains complete in single-sheet XLSX',()=>{
  const sample=fixture();
  sample.counselor.behaviorDescription='DESKRIPSI_UNIK_AWAL '+('observasi-semester '.repeat(320))+'DESKRIPSI_UNIK_AKHIR';
  sample.counselor.followUpPlan='SARAN_UNIK_AWAL '+('tindak-lanjut-orangtua '.repeat(300))+'SARAN_UNIK_AKHIR';
  const data=buildDraftXlsx(sample).toString('utf8');
  for(const tag of ['DESKRIPSI_UNIK_AWAL','DESKRIPSI_UNIK_AKHIR','SARAN_UNIK_AWAL','SARAN_UNIK_AKHIR'])
    assert.ok(data.includes(tag),'XLSX dropped '+tag);
  assert.ok(data.includes('xl/worksheets/sheet1.xml'));
  assert.equal(data.includes('xl/worksheets/sheet2.xml'),false);
});

test('staging PDF fully prints realistic fictitious subject and teacher names in one compact page',()=>{
  const snapshot=fixture();
  snapshot.activities=[{
    date:'2026-10-06',
    subject:'Matematika Fiktif M015',
    teacher:'Pengajar Fiktif M015',
    material:'Latihan pecahan fiktif M015',
    academicNote:'Mempelajari pecahan fiktif',
    attendance:'Hadir',
  }];
  const pdfBytes=buildDraftPdf(snapshot);
  const pdfRaw=pdfBytes.toString('latin1');
  const pdf=extractPdfUnicodeText(pdfBytes);
  assert.match(pdf,/Matematika Fiktif M015/);
  assert.match(pdf,/Pengajar Fiktif M015/);
  assert.doesNotMatch(pdf,/Matematika F\.\.\.|Pengajar Fikt\.\.\./);
  assert.equal((pdfRaw.match(/\/Type \/Page /g)||[]).length,1);
});
test('oversized Mapel and Guru are preserved in a full appendix rather than silently cut',()=>{
  const snapshot=fixture();
  snapshot.activities[0].subject='Mapel '+('Panjang'.repeat(35))+' TOPIK_AKHIR';
  snapshot.activities[0].teacher='Pengajar '+('Berlapis'.repeat(35))+' GURU_AKHIR';
  const pdfBytes=buildDraftPdf(snapshot);
  const pdfRaw=pdfBytes.toString('latin1');
  const pdf=extractPdfUnicodeText(pdfBytes);
  assert.match(pdf,/LAMPIRAN - TEKS LENGKAP/);
  assert.match(pdf,/TOPIK_AKHIR/);
  assert.match(pdf,/GURU_AKHIR/);
  assert.ok((pdfRaw.match(/\/Type \/Page /g)||[]).length>1);
});

test('100-KBM PDF keeps a readable one-line table and full narrative appendix',()=>{
  const snapshot=fixture();
  snapshot.activities=Array.from({length:100},(_,i)=>({
    date:'2026-10-07',subject:'Matematika',teacher:'Pengajar Fiktif',
    material:'QA_PDF_AWAL_'+(i+1)+' '+('uraian pembelajaran panjang '.repeat(5))+' QA_PDF_AKHIR_'+(i+1),
    academicNote:'Catatan fiktif singkat',attendance:'Hadir',
  }));
  const pdfBytes=buildDraftPdf(snapshot);
  const pdfRaw=pdfBytes.toString('latin1');
  const pdf=extractPdfUnicodeText(pdfBytes);
  assert.ok((pdfRaw.match(/\/Type \/Page /g)||[]).length>=4,
    'long KBM must add appendix beyond normal continuation pages');
  assert.ok(pdf.includes('LAMPIRAN #1'),'table must link to complete long text');
  assert.ok(pdf.includes('RINCIAN KBM #1'));
  for(const marker of ['QA_PDF_AWAL_1','QA_PDF_AKHIR_1','QA_PDF_AWAL_100','QA_PDF_AKHIR_100'])
    assert.ok(pdf.includes(marker),'missing in full appendix: '+marker);
});
test('M-053 draft and revision-requested counselor notes stay out of PDF and XLSX, including appendix',()=>{
  const raw=fixture();
  const privateBehavior='RESTRICTED_BEHAVIOR_START '+('private behavior observation '.repeat(200))+' RESTRICTED_BEHAVIOR_END';
  const privateFollowUp='RESTRICTED_FOLLOWUP_START '+('private follow-up plan '.repeat(200))+' RESTRICTED_FOLLOWUP_END';
  const counselor={behaviorDescription:privateBehavior,followUpPlan:privateFollowUp};
  const markers=['RESTRICTED_BEHAVIOR_START','RESTRICTED_BEHAVIOR_END',
    'RESTRICTED_FOLLOWUP_START','RESTRICTED_FOLLOWUP_END'];

  for(const status of ['draft','revision_requested','']) {
    const snapshot={...raw,counselor:{...counselor,status}};
    const pdfBytes=buildDraftPdf(snapshot);
  const pdfRaw=pdfBytes.toString('latin1');
  const pdf=extractPdfUnicodeText(pdfBytes);
    const xlsx=buildDraftXlsx(snapshot).toString('utf8');
    for(const marker of markers){
      assert.equal(pdf.includes(marker),false,'PDF leaked '+marker+' at '+status);
      assert.equal(xlsx.includes(marker),false,'XLSX leaked '+marker+' at '+status);
    }
    assert.doesNotMatch(pdf,/LAMPIRAN - TEKS LENGKAP/,
      'unverified counselor notes must not create a PDF appendix');
  }

  // Ensure the status guard applies even when other legitimate material
  // creates appendix pages (not just the compact first PDF page).
  const withLongKbm={...raw,
    counselor:{...counselor,status:'revision_requested'},
    activities:[{...raw.activities[0],
      material:'PUBLIC_KBM_START '+('synthetic lesson '.repeat(120))+' PUBLIC_KBM_END'}]};
  const pdfWithKbmBytes=buildDraftPdf(withLongKbm);
  const pdfWithKbmRaw=pdfWithKbmBytes.toString('latin1');
  const pdfWithKbm=extractPdfUnicodeText(pdfWithKbmBytes);
  assert.match(pdfWithKbm,/PUBLIC_KBM_START/);
  assert.match(pdfWithKbm,/PUBLIC_KBM_END/);
  assert.match(pdfWithKbm,/LAMPIRAN - TEKS LENGKAP/);
  for(const marker of markers)assert.equal(pdfWithKbm.includes(marker),false);

  for(const status of ['submitted','verified']){
    const allowed={...raw,counselor:{...counselor,status}};
    const pdf=extractPdfUnicodeText(buildDraftPdf(allowed));
    const xlsx=buildDraftXlsx(allowed).toString('utf8');
    for(const marker of markers){
      assert.ok(pdf.includes(marker),'PDF must include '+status+' '+marker);
      assert.ok(xlsx.includes(marker),'XLSX must include '+status+' '+marker);
    }
    assert.match(pdf,/LAMPIRAN - TEKS LENGKAP/);
  }
});
test('M-027 embedded Unicode PDF preserves accented Indonesian prose and search text',()=>{
  const source=fixture();
  source.student={...source.student,name:'José – Célina'};
  source.profile={...source.profile,guardianName:'Ibu Dörte',guardianAddress:'Jalan Mawar 5—A'};
  source.activities=[{...source.activities[0],
    subject:'Bahasa Indonesia – Étika',
    teacher:'Bu Renée',
    material:'Diskusi “empati”, résumé, café dan é—ç',
    academicNote:'Anak berkata: “Saya siap!” – benar'}];
  source.counselor={status:'verified',behaviorDescription:'Motivasi très baik',
    followUpPlan:'Kolaborasi orang tua – guru'};
  const pdf=buildDraftPdf(source);
  const decoded=extractPdfUnicodeText(pdf);
  for(const value of ['José – Célina','Ibu Dörte','Jalan Mawar 5—A',
    'Bahasa Indonesia – Étika','Bu Renée',
    'Diskusi “empati”, résumé, café dan é—ç',
    'Motivasi très baik','Kolaborasi orang tua – guru']){
    assert.ok(decoded.includes(value),'Unicode extraction mismatch: '+value);
  }
  assert.match(pdf.toString('latin1'),/\/FontFile2/);
  assert.match(pdf.toString('latin1'),/\/ToUnicode/);
  assert.doesNotMatch(decoded,/Jos\?|\?tika|caf\?|Ren\?/);
});
test('M-027 unsupported font glyph is explicit, never silently converted to question marks',()=>{
  const source=fixture();
  source.student={...source.student,name:'Siswa Fiktif 🙂'};
  assert.throws(()=>buildDraftPdf(source),/REPORT_PDF_UNSUPPORTED_UNICODE_U\+1F642/);
  // A failure must not pollute the font mapping of the next student's report.
  const recovered=extractPdfUnicodeText(buildDraftPdf(fixture()));
  assert.ok(recovered.includes('Siswa Fiktif'));
});
