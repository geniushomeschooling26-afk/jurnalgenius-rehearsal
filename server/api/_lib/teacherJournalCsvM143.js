// M-143E3C3: serialize only a validated, authorized journal-detail DTO.
// RFC 4180 quoting; spreadsheet formula/control prefix neutralization for untrusted text.
export const TEACHER_JOURNAL_CSV_HEADER='Tanggal,ID Jurnal,Revisi,ID Mata Pelajaran,Materi,Kode Siswa,Kategori,Nama Siswa,Kelas,Absensi,Nilai,Keterangan,Catatan Akademis,Catatan Sikap';
const unsafe=/^(?:[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]|[\t\r\n])/u;
function cell(v){
 if(v===null)return '""';
 const raw=String(v);
 const safe=typeof v==='string'&&unsafe.test(raw)?"'"+raw:raw;
 return '"'+safe.replaceAll('"','""')+'"';
}
export function teacherJournalCsvFilename(id,revision){return 'JurnalGenius-Jurnal-'+id+'-r'+revision+'.csv';}
export function buildTeacherJournalCsv(j){
 const lines=j.students.map(s=>[j.date,j.id,j.revision,j.subjectId,j.material,s.id,s.kategori,s.nama,s.kelas,s.status,s.nilai,s.keterangan,s.catatanAkademis,s.catatanSikap].map(cell).join(','));
 return '\uFEFF'+TEACHER_JOURNAL_CSV_HEADER+'\r\n'+lines.join('\r\n')+'\r\n';
}
