import {includedCounselorNotes} from './counselorParentDraftPolicy.js';
// Parent-report blanko-derived layout for internal drafts, not a 1:1 copy of sensitive workbook.
const cell=(v,s=0)=>({v:v??'',s});
const label=(name,value)=>[cell(name,3),cell(value,4)];
const section=name=>[cell(name,2)];
const blank=()=>[];
function chunks(input,max=220){
  const text=limited(input,4000);
  if(!text)return [''];
  const words=text.split(/\s+/); const out=[];let cur='';
  for(let word of words){
    while(word.length>max){if(cur){out.push(cur);cur='';}out.push(word.slice(0,max));word=word.slice(max);}
    if((cur+' '+word).trim().length>max){if(cur)out.push(cur);cur=word;}
    else cur+=(cur?' ':'')+word;
  }
  if(cur)out.push(cur);
  return out;
}
function display(value){return value==null?'':String(value);}
function limited(value,max=32000){return display(value).slice(0,max);}
export function buildDraftReportLayout(snapshot){
  if(snapshot?.reportType!=='internal_preview'||snapshot?.issuable!==false||snapshot?.finalized!==false)
    throw new Error('DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW');
  const s=snapshot.student||{},p=snapshot.profile||{},g=snapshot.attitudes||{},c=includedCounselorNotes(snapshot.counselor);
  const counts=snapshot.journalEntryCounts||{};
  const rows=[
    [cell('GENIUS HOMESCHOOLING',1)],
    [cell('LAPORAN PERKEMBANGAN BULANAN SISWA',1)],
    [cell('DRAF INTERNAL - BELUM SAH / TIDAK UNTUK ORANG TUA',6)],
    blank(),
    [cell('NAMA SISWA',3),cell(s.name,4),'',cell('NIS',3),cell(p.nis,4),'',cell('BULAN',3),cell(snapshot.month,4)],
    [cell('KELAS',3),cell(p.className,4),'',cell('JENJANG',3),cell(s.level,4),'',cell('PROGRAM',3),cell(p.program,4)],
    [cell('KODE SISWA',3),cell(s.code,4),'',cell('LAHIR',3),cell([p.birthPlace,p.birthDate].filter(Boolean).join(', '),4)],
    [cell('ORANG TUA/WALI',3),cell(p.guardianName,4),'',cell('TELEPON',3),cell(p.guardianPhone,4)],
    [cell('ALAMAT',3),cell(p.guardianAddress,4)],
    [cell('SEMESTER / TAHUN AJARAN',3),cell('Belum ditetapkan',5)],
    blank(),
    section('A. LAPORAN KEGIATAN BELAJAR MENGAJAR'),
    [cell('HARI / TANGGAL',3),cell('SESI',3),cell('MAPEL',3),cell('GURU',3),
      cell('MATERI',3),cell('ABSENSI',3),cell('KETERANGAN',3)],
  ];
  const activity=snapshot.activities||[];
  const summaries=activity.slice(0,10);
  for(const item of summaries)rows.push([
    cell(item.date,4),cell('',4),cell(item.subject,4),cell(item.teacher,4),
    cell(limited(item.material,1200),4),cell(item.attendance,4),
    cell(limited(item.attendanceNote||item.academicNote,1200),4),
  ]);
  if(!activity.length)rows.push([cell('Belum ada catatan KBM untuk periode ini.',5)]);
  if(activity.length>10)rows.push([cell('Data KBM lainnya: lihat sheet KEGIATAN KBM (seluruh '+activity.length+' entri).',5)]);
  if(!activity.length)rows.push([]);
  rows.push(blank(),[cell('B. KEHADIRAN (HITUNGAN BARIS JURNAL)',2),'','',
    cell('C. PENILAIAN ASPEK SIKAP',2)]);
  rows.push([cell('STATUS',3),cell('ENTRI',3),'',cell('ASPEK SIKAP',3),cell('NILAI',3)]);
  const aspects=[
    ['Kerajinan',g.kerajinan],['Kesopanan',g.kesopanan],
    ['Kedisiplinan',g.kedisiplinan],['Tanggung Jawab',g.tanggungJawab],
    ['Toleransi',g.toleransi],['Komunikasi',g.komunikasi],
  ];
  for(let i=0;i<6;i++){
    const status=['Hadir','Izin','Sakit','Alpa'][i];
    rows.push([
      cell(status||'',3),cell(status?String(counts[status]??0):'',4),'',
      cell(aspects[i][0],3),cell(aspects[i][1],4),
    ]);
  }
  rows.push([cell('BUKAN total sesi resmi; nomor sesi dan Skype/Independence belum tersedia.',5)]);
  rows.push([cell('Skala A-D masih draf; belum ada kebijakan akademik yang disahkan.',5)]);
  rows.push(blank(),section('D. CATATAN KONSELOR'));
  rows.push([cell('1. Deskripsi Sikap',3)]);
  for(const piece of chunks(c?.behaviorDescription||'Belum ada laporan konselor yang dikirim.'))rows.push([cell(piece,4)]);
  rows.push([cell('2. Saran / Tindak Lanjut',3)]);
  for(const piece of chunks(c?.followUpPlan||''))rows.push([cell(piece,4)]);
  rows.push(blank(),[cell('Konselor',3),'','',cell('Wali Kelas',3),'','',cell('Kepala Sekolah',3)]);
  rows.push([cell('(Belum ditandatangani)',5),'','',cell('(Belum ditandatangani)',5),'','',cell('(Belum ditandatangani)',5)]);
  rows.push(blank(),section('STATUS KELENGKAPAN / CATATAN VALIDASI'));
  for(const issue of snapshot.missing||[])rows.push([cell('PERLU DILENGKAPI',6),cell(issue,4)]);
  for(const issue of snapshot.warnings||[])rows.push([cell('PERINGATAN',5),cell(issue,4)]);
  rows.push([cell('TIDAK BOLEH DITERBITKAN: PDF/XLSX INI HANYA UNTUK TINJAUAN INTERNAL',6)]);
  const summaryRows=rows;
  const kbms=[
    [cell('A. LAPORAN KEGIATAN BELAJAR MENGAJAR',1)],
    [cell('DRAF INTERNAL - DATA LENGKAP, BUKAN JUMLAH SESI RESMI',6)],
    [cell('HARI / TANGGAL',3),cell('SESI',3),cell('MAPEL',3),cell('GURU',3),
      cell('MATERI',3),cell('ABSENSI',3),cell('KETERANGAN',3)],
  ];
  for(const item of activity)kbms.push([
    cell(item.date,4),cell('',4),cell(item.subject,4),cell(item.teacher,4),
    cell(limited(item.material,1200),4),cell(item.attendance,4),
    cell(limited(item.attendanceNote||item.academicNote,1200),4),
  ]);
  if(!activity.length)kbms.push([cell('Tidak ada kegiatan yang tercatat.',5)]);
  const findRow = label => summaryRows.findIndex(row => row.some(cell =>
    cell && typeof cell === 'object' && String(cell.v||'').startsWith(label))) + 1;
  const sections=['A. LAPORAN','D. CATATAN','STATUS KELENGKAPAN'];
  const bodyMerges=summaryRows.flatMap((row,index)=>{
    const n=index+1;
    if(row.length===1 && typeof row[0]==='object' && [4,5].includes(row[0].s))
      return ['A'+n+':H'+n];
    if(row.length===2 && ['PERLU DILENGKAPI','PERINGATAN'].includes(row[0]?.v))
      return ['B'+n+':H'+n];
    return [];
  });
  const summaryMerges=['A1:H1','A2:H2','A3:H3',...bodyMerges,
    ...sections.map(label=>{const n=findRow(label);return 'A'+n+':H'+n;}),
    'A'+findRow('B. KEHADIRAN')+':C'+findRow('B. KEHADIRAN'),
    'D'+findRow('B. KEHADIRAN')+':H'+findRow('B. KEHADIRAN'),
  ];
  return {
    summaryRows,kbmRows:kbms,
    summaryWidths:[20,20,24,23,30,16,24,20],
    kbmWidths:[19,12,24,24,60,18,64],
    summaryMerges,
    kbmmMerges:['A1:G1','A2:G2'],
  };
}
