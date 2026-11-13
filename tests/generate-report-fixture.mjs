import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDraftXlsx } from '../server/api/_lib/reportDraftXlsx.js';
import { buildDraftPdf } from '../server/api/_lib/reportDraftPdf.js';
import { buildReadableDraftPdf } from '../server/api/_lib/reportReadableDraftPdf.js';

const out=join(process.env.RUNNER_TEMP||'/tmp','jurnalgenius-draft-samples');
mkdirSync(out,{recursive:true});
const month='2026-10';
const report={
  reportType:'internal_preview',finalized:false,issuable:false,month,
  student:{id:'20000000-0000-4000-8000-000000000066',name:'Siswa Fiktif',code:'SD066',level:'SD'},
  profile:{nis:'NIS-FAKE-066',className:'5 SD',birthPlace:'Contoh Kota',
    birthDate:'2016-01-11',program:'Reguler',guardianName:'Wali Fiktif',
    guardianPhone:'0000000000',guardianAddress:'Alamat fiktif, tidak nyata',
    registeredOn:'2026-07-11'},
  attitudes:{kerajinan:'A',kesopanan:'B',kedisiplinan:'B',tanggungJawab:'A',toleransi:'',komunikasi:'B'},
  counselor:{behaviorDescription:'Catatan uji yang telah diverifikasi (bukan data siswa nyata).',
    followUpPlan:'Contoh pendampingan komunikasi.',status:'verified'},
  journalEntryCounts:{Hadir:20,Izin:0,Sakit:4,Alpa:0},
  activities:Array.from({length:24},(_,i)=>({
    journalId:'journal-'+i,date:'2026-10-'+String(i%22+1).padStart(2,'0'),
    subject:i%2?'Bahasa Indonesia':'Matematika',
    teacher:'Pengajar Fiktif',
    material:i===0?'Literasi & tanda < >; rumus teks =1+1, bukan formula':'Latihan materi ke-'+i,
    attendance:i%7===0?'Sakit':'Hadir',
    academicNote:'Siswa mengikuti kegiatan pembelajaran dalam contoh.',
  })),
  missing:['Satu nilai aspek sikap belum terisi.'],
  warnings:['Skala A-D, sesi resmi, dan tanda tangan belum disahkan.'],
};
writeFileSync(join(out,'CONTOH-DRAF-JurnalGenius.xlsx'),buildDraftXlsx(report));
writeFileSync(join(out,'CONTOH-DRAF-JurnalGenius.pdf'),buildDraftPdf(report));
console.log('Synthetic PDF/XLSX exported to '+out);


const dense={
  ...report,
  student:{...report.student,name:'Siswa Fiktif QA-100',code:'STG-QA-100'},
  profile:{...report.profile,nis:'STG-QA-NIS-100'},
  activities:Array.from({length:100},(_,i)=>({
    journalId:'synthetic-session-'+String(i+1),
    date:'2026-10-'+String(i%28+1).padStart(2,'0'),
    subject:i%3===0?'Matematika Fiktif':i%3===1?'Bahasa Indonesia Fiktif':'IPA Fiktif',
    teacher:'Pengajar Fiktif Uji',
    material:'QA100_MATERI_'+String(i+1).padStart(3,'0')
      +' Materi demonstrasi dengan kata-kata berbeda untuk menguji pembungkusan baris.',
    attendance:i%7===0?'Sakit':'Hadir',
    academicNote:'QA100_KETERANGAN_'+String(i+1).padStart(3,'0')+' - pembelajaran fiktif.',
  })),
  journalEntryCounts:{Hadir:85,Izin:0,Sakit:15,Alpa:0},
};
writeFileSync(join(out,'QA-100-KBM-REPORT.xlsx'),buildDraftXlsx(dense));
writeFileSync(join(out,'QA-100-KBM-REPORT.pdf'),buildDraftPdf(dense));

const long={
  ...report,
  student:{...report.student,name:'Siswa Fiktif QA-LAMPIRAN',code:'STG-QA-LAMPIRAN'},
  profile:{...report.profile,nis:'STG-QA-NIS-LAMPIRAN'},
  activities:[{
    journalId:'synthetic-overflow-001',date:'2026-10-15',
    subject:'Mapel fiktif dengan judul panjang untuk QA',
    teacher:'Pengajar Fiktif Bukan Guru Asli',
    material:'QA_MATERI_AWAL '+('materi pembelajaran sintetis '.repeat(190))+' QA_MATERI_AKHIR',
    attendance:'Hadir',
    academicNote:'QA_CATATAN_AWAL '+('catatan akademik sintetis '.repeat(90))+' QA_CATATAN_AKHIR',
  }],
  journalEntryCounts:{Hadir:1,Izin:0,Sakit:0,Alpa:0},
  counselor:{
    status:'verified',
    behaviorDescription:'QA_KONSELOR_AWAL '+('pengamatan sikap sintetis '.repeat(110))+' QA_KONSELOR_AKHIR',
    followUpPlan:'QA_SARAN_AWAL '+('tindak lanjut sintetis '.repeat(100))+' QA_SARAN_AKHIR',
  },
};
writeFileSync(join(out,'QA-LAMPIRAN-REPORT.xlsx'),buildDraftXlsx(long));
writeFileSync(join(out,'QA-LAMPIRAN-REPORT.pdf'),buildDraftPdf(long));

const oversized={
  ...long,
  student:{...long.student,name:'Siswa Fiktif QA-OVER32K'},
  profile:{...long.profile,nis:'STG-QA-NIS-OVER32K'},
  activities:[{
    ...long.activities[0],
    material:'QA_OVER32K_AWAL '+('materi sintetis '.repeat(2500))+' QA_OVER32K_AKHIR',
  }],
  counselor:{...long.counselor,behaviorDescription:'Observasi pendek hanya untuk file QA OVER32K.'},
};
writeFileSync(join(out,'QA-OVER32K-REPORT.xlsx'),buildDraftXlsx(oversized));

const another={
  ...report,
  student:{...report.student,name:'Siswa Fiktif QA-B',code:'STG-QA-B'},
  profile:{...report.profile,nis:'STG-QA-NIS-B',guardianName:'Wali Fiktif QA-B'},
  counselor:{status:'verified',behaviorDescription:'QA-CATATAN-KHUSUS-SISWA-B',followUpPlan:'QA-SARAN-KHUSUS-SISWA-B'},
};
writeFileSync(join(out,'QA-SISWA-B-REPORT.xlsx'),buildDraftXlsx(another));
writeFileSync(join(out,'README-DATA-FIKTIF.txt'),
  'M-025 synthetic report QA only. All student, guardian, teacher and counselor data are fictional.\n'
  +'QA-100-KBM: many activity rows; QA-LAMPIRAN: multi-page long narratives;\n'
  +'QA-OVER32K: one text input beyond Excel per-cell capacity;\n'
  +'QA-SISWA-B: distinct fictional student for cross-student isolation checks.\n'
  +'Every export must remain DRAF INTERNAL, never an official parent report.\n');
console.log('M-025 synthetic 100-row, long narrative, 32K and student isolation fixtures generated.');


const unicode={
  ...report,
  student:{...report.student,name:'José – Célina',code:'STG-QA-UNICODE'},
  profile:{...report.profile,guardianName:'Ibu Dörte'},
  activities:[{
    journalId:'synthetic-unicode-001',date:'2026-10-14',
    subject:'Bahasa Indonesia – Étika',teacher:'Bu Renée',
    material:'Diskusi “empati” dan café – résumé',
    academicNote:'Murid berkata: “Saya siap!”',attendance:'Hadir',
  }],
  journalEntryCounts:{Hadir:1,Izin:0,Sakit:0,Alpa:0},
  counselor:{status:'verified',behaviorDescription:'Motivasi très baik',
    followUpPlan:'Kolaborasi orang tua – guru'},
};
writeFileSync(join(out,'QA-UNICODE-REPORT.pdf'),buildDraftPdf(unicode));


// M-030: candidate printable alternative; NOT exposed as a school/parent export.
for(const [name,example] of [
  ['M030-READABLE-24-KBM.pdf',report],
  ['M030-READABLE-100-KBM.pdf',dense],
  ['M030-READABLE-LONG-APPENDIX.pdf',long],
  ['M030-READABLE-UNICODE.pdf',unicode],
])writeFileSync(join(out,name),buildReadableDraftPdf(example));
console.log('M-030 readable-layout A/B PDF fixtures generated (synthetic only).');
