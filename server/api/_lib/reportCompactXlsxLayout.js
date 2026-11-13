import { reportActivityRemark } from './reportActivityRemark.js';
// One compact report worksheet, ordered like the school-supplied sample report.pdf.
// Values absent from source remain empty; this is never an official signed report.
const c=(value,style=0)=>({v:String(value??''),s:style});
const MONTHS=['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI',
  'AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
function birth(p){return [p.birthPlace,p.birthDate].filter(Boolean).join(', ');}
function str(v){return v===null||v===undefined?'':String(v);}
export function compactWorksheet(snapshot){
  if(snapshot?.reportType!=='internal_preview'||snapshot?.finalized!==false||snapshot?.issuable!==false)
    throw new Error('DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW');
  const s=snapshot.student||{},p=snapshot.profile||{},g=snapshot.attitudes||{},co=snapshot.counselor||{};
  const counts=snapshot.journalEntryCounts||{};
  const m=MONTHS[Number(snapshot.month?.slice(5,7))-1]||'';
  const profile=[
    [['NIS',p.nis],['SEMESTER','']],
    [['NAMES',s.name],['BULAN',m]],
    [['DATE OF BIRTH',birth(p)],['TAHUN','']],
    [['CLASS',p.className],['ORANG TUA / WALI',p.guardianName]],
    [['GRADE',s.level],['NO HP',p.guardianPhone]],
    [['PROGRAM',p.program],['ALAMAT',p.guardianAddress]],
    [['STATUS',s.isActive===true?'AKTIF':s.isActive===false?'NONAKTIF':''],['','']],
  ];
  const rows=[
    [c('Genius Homeschooling',1)],
    [c('LAPORAN PERKEMBANGAN BULANAN SISWA',1)],
    [c('GENIUS HOMESCHOOLING',1)],
    [],
    [c('DATA SISWA',2)],
  ];
  const merges=['A1:G1','A2:G2','A3:G3','A5:G5'];
  for(const [a,b] of profile){
    rows.push([c(a[0],3),c(':'),c(a[1],4),c(b[0],3),c(':'),c(b[1],4),'']);
    const num=rows.length;merges.push('F'+num+':G'+num);
  }
  rows.push([]);
  rows.push([c('A. LAPORAN KEGIATAN BELAJAR MENGAJAR',2)]);
  merges.push('A'+rows.length+':G'+rows.length);
  rows.push(['NO','HARI / TANGGAL','SESI','MAPEL','GURU','MATERI','KETERANGAN'].map(x=>c(x,3)));
  let number=1;
  for(const a of snapshot.activities||[]){
    rows.push([c(number++,4),c(a.date,4),c(a.session,4),c(a.subject,4),
      c(a.teacher,4),c(a.material,4),c(reportActivityRemark(a),4)]);
  }
  if(number===1){
    rows.push([c('Belum ada catatan KBM.',4)]);
    merges.push('A'+rows.length+':G'+rows.length);
  }
  rows.push([]);
  const bc=rows.length+1;
  rows.push([c('B. KEHADIRAN (Entri Jurnal)',3),'',c('JUMLAH',3),
    c('C. ASPEK SIKAP',3),'','',c('NILAI',3)]);
  merges.push('A'+bc+':B'+bc,'D'+bc+':F'+bc);
  rows.push([c('STATUS',3),'','',c('INDIKATOR',3),'','',c('NILAI',3)]);
  merges.push('A'+rows.length+':B'+rows.length,'D'+rows.length+':F'+rows.length);
  const absence=[['HADIR',counts.Hadir],['IZIN',counts.Izin],['SAKIT',counts.Sakit],
    ['ABSEN',counts.Alpa],['SKYPE',null],['INDEPENDENCE',null]];
  const aspects=[
    ['KERAJINAN',g.kerajinan],['KESOPANAN',g.kesopanan],
    ['KEDISIPLINAN',g.kedisiplinan],['TANGGUNG JAWAB',g.tanggungJawab],
    ['TOLERANSI',g.toleransi],['KOMUNIKASI',g.komunikasi],
  ];
  for(let i=0;i<6;i++){
    rows.push([c(absence[i][0],4),c(':'),c(absence[i][1]==null?'-':absence[i][1],4),
      c((i+1)+' '+aspects[i][0],4),'','',c(aspects[i][1],4)]);
    merges.push('D'+rows.length+':F'+rows.length);
  }
  rows.push([]);
  rows.push([c('D. CATATAN KONSELOR',2)]);
  merges.push('A'+rows.length+':G'+rows.length);
  for(const [label,note] of [
    ['1. Deskripsi Sikap',co.behaviorDescription],
    ['2. Saran',co.followUpPlan],
  ]){
    rows.push([c(label,3)]);
    merges.push('A'+rows.length+':G'+rows.length);
    rows.push([c(str(note),4)]);
    merges.push('A'+rows.length+':G'+rows.length);
    rows.push([]);
  }
  rows.push([c('Konselor',3),'','','','','',c('Wali Kelas',3)]);
  rows.push([]);
  rows.push([c('_________________',4),'','','','','',c('_________________',4)]);
  rows.push([]);
  rows.push(['','','',c('Kepala Sekolah',3)]);
  rows.push([]);
  rows.push(['','','',c('_________________',4)]);
  rows.push([]);
  rows.push([c('DRAF INTERNAL - TIDAK UNTUK ORANG TUA',5)]);
  merges.push('A'+rows.length+':G'+rows.length);
  return {rows,merges,widths:[9,27,12,23,18,50,63]};
}
