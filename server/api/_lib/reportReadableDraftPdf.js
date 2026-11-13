import {includedCounselorNotes} from './counselorParentDraftPolicy.js';
import { createReportPdfFonts, normalizeReportText } from './reportUnicodeFont.js';
import { reportActivityRemark } from './reportActivityRemark.js';
import { serializeDraftPdfStreams } from './reportDraftPdf.js';

// M-030 prototype only. Not wired to an API, download button, school blanko,
// or any parent-facing channel. No approved layout is modified.
const WIDTH=612, HEIGHT=792, LEFT=51, RIGHT=561, BODY_WIDTH=RIGHT-LEFT;
const TOP=700, BOTTOM=84;
const NAVY=[.09,.18,.29], GREY=[.35,.42,.50], BLUE=[.92,.96,.99];
const YELLOW=[1,.91,.62], BLACK=[.12,.17,.22];

function pdfNumber(n){return Number(n.toFixed(3));}
function drawText(cmd,fonts,content,x,y,size=9,weight='regular',color=BLACK){
  const face=weight==='bold'?fonts.bold:fonts.regular;
  cmd.push(color.join(' ')+' rg BT /'+(weight==='bold'?'F2':'F1')+' '+size+
    ' Tf '+pdfNumber(x)+' '+pdfNumber(y)+' Td <'+face.encode(content)+'> Tj ET');
}
function line(cmd,x1,y1,x2,y2,color=GREY,width=.5){
  cmd.push(color.join(' ')+' RG '+width+' w '+pdfNumber(x1)+' '+
    pdfNumber(y1)+' m '+pdfNumber(x2)+' '+pdfNumber(y2)+' l S');
}
function rectangle(cmd,x,y,w,h,color){
  cmd.push(color.join(' ')+' rg '+pdfNumber(x)+' '+pdfNumber(y)+
    ' '+pdfNumber(w)+' '+pdfNumber(h)+' re f');
}
function wrapMeasured(value,width,size,face){
  // This wraps actual font advances; never truncates or substitutes an ellipsis.
  const normalized=normalizeReportText(value).replace(/ +/g,' ').trim();
  if(!normalized)return [''];
  const words=normalized.split(' ');
  const lines=[];
  let current='';
  for(let word of words){
    while(word && face.measure(word,size)>width){
      if(current){lines.push(current);current='';}
      const characters=Array.from(word);
      let n=1;
      while(n<characters.length &&
        face.measure(characters.slice(0,n+1).join(''),size)<=width)n++;
      lines.push(characters.slice(0,n).join(''));
      word=characters.slice(n).join('');
    }
    if(!word)continue;
    const next=current?current+' '+word:word;
    if(face.measure(next,size)<=width)current=next;
    else{if(current)lines.push(current);current=word;}
  }
  if(current)lines.push(current);
  return lines;
}
function displayDate(value){
  // Do not infer academic calendars or dates from incomplete source strings.
  return String(value??'');
}
function confirmedCounselor(snapshot){
  return includedCounselorNotes(snapshot.counselor);
}

// Side-by-side candidate for internal academic review. Print at 100% on Letter.
export function buildReadableDraftPdf(snapshot){
  if(snapshot?.reportType!=='internal_preview'||snapshot?.finalized!==false
    ||snapshot?.issuable!==false)
    throw new Error('DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW');
  const fonts=createReportPdfFonts();
  const pages=[];
  let cmd=null,y=TOP;
  function newPage(){
    cmd=[];
    pages.push(cmd);
    rectangle(cmd,0,756,WIDTH,36,NAVY);
    cmd.push('q 57 0 0 20 51 730 cm /Logo Do Q');
    drawText(cmd,fonts,'GENIUS HOMESCHOOLING',119,774,11,'bold',[1,1,1]);
    drawText(cmd,fonts,'LAPORAN SISWA — OPSI TATA LETAK M-030',119,762,8.7,
      'regular',[1,1,1]);
    rectangle(cmd,LEFT,710,BODY_WIDTH,21,YELLOW);
    drawText(cmd,fonts,'PROTOTIPE DRAF INTERNAL — BUKAN LAPORAN RESMI',LEFT+8,717,9,'bold',NAVY);
    y=TOP;
  }
  function ensure(height=15){
    if(y-height<BOTTOM)newPage();
  }
  function section(value){
    ensure(42);
    y-=8;
    rectangle(cmd,LEFT,y-16,BODY_WIDTH,20,BLUE);
    drawText(cmd,fonts,value,LEFT+9,y-10,10.7,'bold',NAVY);
    y-=27;
  }
  function paragraph(value,options={}){
    const size=options.size??9.2;
    const spacing=options.lineSpacing??13.5;
    const color=options.color??BLACK;
    const weight=options.weight??'regular';
    const inset=options.inset??0;
    const width=BODY_WIDTH-inset-8;
    const face=weight==='bold'?fonts.bold:fonts.regular;
    const lines=wrapMeasured(value,width,size,face);
    for(const entry of lines){
      ensure(spacing+1);
      drawText(cmd,fonts,entry,LEFT+inset,y,size,weight,color);
      y-=spacing;
    }
    y-=options.after??2.4;
  }
  function labeled(label,value){
    paragraph(label+': '+normalizeReportText(value),{size:9.2,lineSpacing:13.5});
  }
  newPage();
  paragraph('LAPORAN PERKEMBANGAN BULANAN SISWA',{size:14,weight:'bold',color:NAVY,after:4});
  paragraph('Desain alternatif untuk pembandingan visual. Tidak menyatakan standar akademik baru.',
    {size:8.5,color:GREY,after:7});
  section('A. DATA SISWA');
  const st=snapshot.student||{},profile=snapshot.profile||{};
  const fields=[
    ['Nama siswa',st.name],['NIS',profile.nis],['Kode siswa',st.code],
    ['Jenjang',st.level],['Kelas',profile.className],['Program',profile.program],
    ['Tempat lahir',profile.birthPlace],['Tanggal lahir',profile.birthDate],
    ['Status siswa',st.isActive===true?'Aktif':st.isActive===false?'Nonaktif':''],
    ['Bulan laporan',snapshot.month],['Semester',''],['Tahun ajaran',''],
    ['Orang tua/wali',profile.guardianName],['Kontak wali',profile.guardianPhone],
    ['Alamat',profile.guardianAddress],
  ];
  for(const [label,value] of fields)labeled(label,value||'');
  section('B. KEGIATAN BELAJAR MENGAJAR');
  const activities=Array.isArray(snapshot.activities)?snapshot.activities:[];
  if(!activities.length)paragraph('Belum ada kegiatan yang dapat ditampilkan.',{size:9.2});
  for(const [index,activity] of activities.entries()){
    ensure(77);
    const num=String(index+1).padStart(3,'0');
    rectangle(cmd,LEFT,y-12,BODY_WIDTH,18,BLUE);
    drawText(cmd,fonts,'KBM #'+num,LEFT+8,y-7,9.5,'bold',NAVY);
    y-=23;
    paragraph('Tanggal: '+displayDate(activity.date)+'  |  Sesi: '+(activity.session||''),
      {size:9.2,lineSpacing:13.5});
    paragraph('Mata pelajaran: '+(activity.subject||'')+'  |  Pengajar: '+(activity.teacher||''),
      {size:9.2,lineSpacing:13.5});
    paragraph('Kehadiran: '+(activity.attendance||''),{size:9.2,lineSpacing:13.5});
    labeled('Materi',activity.material||'');
    labeled('Keterangan',reportActivityRemark(activity));
    y-=7;
  }
  section('C. KEHADIRAN DAN ASPEK SIKAP');
  const counts=snapshot.journalEntryCounts||{};
  for(const [label,key] of [['Hadir','Hadir'],['Izin','Izin'],['Sakit','Sakit'],['Alpa','Alpa']])
    labeled('Entri jurnal '+label,counts[key]??'');
  const att=snapshot.attitudes||{};
  for(const [label,key] of [
    ['Kerajinan','kerajinan'],['Kesopanan','kesopanan'],['Kedisiplinan','kedisiplinan'],
    ['Tanggung jawab','tanggungJawab'],['Toleransi','toleransi'],
    ['Komunikasi','komunikasi']])labeled(label,att[key]||'');
  section('D. CATATAN KONSELOR');
  const c=confirmedCounselor(snapshot);
  labeled('Deskripsi sikap',c.behaviorDescription||'');
  labeled('Saran/tindak lanjut',c.followUpPlan||'');
  ensure(125);
  y-=10;
  paragraph('Ruang paraf — sengaja kosong, belum disahkan',
    {size:9,weight:'bold',color:GREY,after:30});
  const positions=[
    [LEFT+72,'Konselor'],[LEFT+255,'Wali Kelas'],[LEFT+435,'Kepala Sekolah'],
  ];
  for(const [x,label] of positions){
    line(cmd,x-56,y,x+55,y,GREY,.7);
    const measure=fonts.bold.measure(label,9.2);
    drawText(cmd,fonts,label,x-measure/2,y-14,9.2,'bold',GREY);
  }
  pages.forEach((page,index)=>{
    line(page,LEFT,60,RIGHT,60,GREY,.5);
    drawText(page,fonts,'DRAF INTERNAL - TIDAK UNTUK ORANG TUA',LEFT,43,8.5,
      'bold',NAVY);
    const tag='Halaman '+(index+1)+' / '+pages.length;
    drawText(page,fonts,tag,RIGHT-fonts.regular.measure(tag,8.5),43,8.5);
  });
  return serializeDraftPdfStreams(pages.map(page=>page.join('\n')),fonts);
}
