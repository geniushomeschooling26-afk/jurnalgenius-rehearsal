import {includedCounselorNotes} from './counselorParentDraftPolicy.js';
import { inflateSync, deflateSync } from 'node:zlib';
import { REPORT_BRAND_LOGO_PNG } from './reportBrandLogoData.js';
import { reportActivityRemark } from './reportActivityRemark.js';
import { createReportPdfFonts, normalizeReportText } from './reportUnicodeFont.js';

// Mimics the single-page, compact Genius monthly report PDF supplied by the school.
// These are draft exports only: no signer name, signature image or approval is forged.
const PAGE_W = 612;
const PAGE_H = 792;
const X = 57;
const W = 425;
// Allocate readable widths for subject and teacher; all seven cells still total 425 pt.
const A_COLS = [14, 75, 22, 48, 48, 105, 113];
const INDONESIAN_MONTHS = ['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI',
  'AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
const YELLOW=[1,0.852,0.408];
const BLUE=[0.855,0.928,0.975];
const GREY=[0.85,0.85,0.85];
const BLACK=[0.08,0.08,0.08];

// This generator is entirely synchronous: rendering one document cannot
// yield to a second request. Restore the previous set in a finally block.
let currentPdfFonts = null;
function activeFonts(){
  if(!currentPdfFonts)throw new Error('REPORT_PDF_FONT_CONTEXT_MISSING');
  return currentPdfFonts;
}
function estimateWidth(text,font){
  return activeFonts().regular.measure(text,font);
}
function fitText(text,max,font=6,min=3.1){
  const t=normalizeReportText(text);
  const chars=Array.from(t);
  if(estimateWidth(t,font)<=max)return {text:t,size:font};
  // Leave a small width safety margin: floating-point equality could round up
  // and silently replace an otherwise readable full cell with an ellipsis.
  const size=Math.max(min,font*max*0.995/Math.max(1,estimateWidth(t,font)));
  if(estimateWidth(t,size)<=max)return {text:t,size};
  let lo=0,hi=chars.length;
  while(lo<hi){
    const mid=Math.ceil((lo+hi)/2);
    if(estimateWidth(chars.slice(0,mid).join('')+'...',size)<=max)lo=mid;
    else hi=mid-1;
  }
  return {text:chars.slice(0,Math.max(0,lo)).join('')+'...',size,clipped:true};
}
function wrap(text,maxWidth,size,maxLines=2){
  const words=normalizeReportText(text).trim().split(/\s+/).filter(Boolean);
  if(!words.length)return [''];
  const lines=[];let current='';
  for(const word of words){
    if(estimateWidth(current+(current?' ':'')+word,size)<=maxWidth){
      current+=(current?' ':'')+word;
    }else{
      if(current)lines.push(current);
      current=word;
    }
  }
  if(current)lines.push(current);
  if(lines.length<=maxLines&&lines.every(l=>estimateWidth(l,size)<=maxWidth))
    return lines;
  return null;
}

// The compact PDF keeps two lines per cell. Longer material and submitted counselor
// notes are printed *in full* on continuation pages rather than silently discarded.
function wrapAll(value,maxWidth,size){
  const words=normalizeReportText(value).trim().split(/\s+/).filter(Boolean);
  if(!words.length)return [''];
  const lines=[];
  let line='';
  for(let word of words){
    // Even a single uninterrupted token must be emitted, not elided.
    while(estimateWidth(word,size)>maxWidth){
      if(line){lines.push(line);line='';}
      const chars=Array.from(word);
      let end=1;
      while(end<chars.length&&estimateWidth(chars.slice(0,end+1).join(''),size)<=maxWidth)end++;
      lines.push(chars.slice(0,end).join(''));
      word=chars.slice(end).join('');
    }
    if(!word)continue;
    const joined=line?line+' '+word:word;
    if(estimateWidth(joined,size)<=maxWidth)line=joined;
    else {if(line)lines.push(line);line=word;}
  }
  if(line)lines.push(line);
  return lines;
}
function fullTextAppendixGroups(snapshot,activities){
  const entries=[];
  for(const [index,activity] of activities.entries()){
    const material=activity.material||'';
    const comment=reportActivityRemark(activity);
    const shortFields=[formattedDate(activity.date),activity.session||'',activity.subject||'',activity.teacher||''];
    const baseFonts=[4.2,4.5,4.55,4.55];
    const shortFits=shortFields.every((value,i)=>
      !fitText(value,A_COLS[i+1]-3,baseFonts[i],3.4).clipped);
    const dense=activities.length>24;
    const materialFits=dense?!fitText(material,A_COLS[5]-3,4.35,4.0).clipped
      :Boolean(wrap(material,A_COLS[5]-3,3.4,2));
    const commentFits=dense?!fitText(comment,A_COLS[6]-3,4.35,4.0).clipped
      :Boolean(wrap(comment,A_COLS[6]-3,3.4,2));
    if(shortFits && materialFits && commentFits) continue;
    entries.push({
      title:'RINCIAN KBM #'+(index+1),
      fields:[
        ['Hari / tanggal',formattedDate(activity.date)],
        ['Sesi',activity.session||''],
        ['Mapel',activity.subject||''],
        ['Guru',activity.teacher||''],
        ['Materi',material],
        ['Keterangan',comment],
        ['Kehadiran',activity.attendance||''],
      ],
    });
  }
  const counselor=includedCounselorNotes(snapshot.counselor);
  for(const [title,value] of [
    ['DESKRIPSI SIKAP KONSELOR',counselor.behaviorDescription||''],
    ['SARAN KONSELOR',counselor.followUpPlan||''],
  ]){
    if(value && !wrap(value,W-9,4.2,2))
      entries.push({title,fields:[['Teks lengkap',value]]});
  }
  if(!entries.length)return [];
  const lines=[];
  for(const entry of entries){
    if(lines.length)lines.push({value:'',bold:false});
    lines.push({value:entry.title,bold:true});
    for(const [label,value] of entry.fields){
      for(const segment of wrapAll(label+': '+normalizeReportText(value),W-10,5.4))
        lines.push({value:segment,bold:false});
    }
  }
  const pageLines=58,groups=[];
  for(let i=0;i<lines.length;i+=pageLines)groups.push(lines.slice(i,i+pageLines));
  return groups;
}
function appendixPage(lines,pageIndex,pagesCount){
  const cmd=[];
  drawTitle(cmd);
  heading(cmd,'LAMPIRAN - TEKS LENGKAP',704);
  let y=684;
  for(const line of lines){
    if(line.value)text(cmd,line.value,X+3,y,5.4,line.bold?'F2':'F1');
    y-=8;
  }
  text(cmd,'DRAF INTERNAL - TIDAK UNTUK ORANG TUA',X,185,4.5,'F1',[.42,.42,.42]);
  right(cmd,'Halaman '+(pageIndex+1)+' / '+pagesCount,X+W,185,4.4);
  return cmd.join('\n');
}

function drawLine(cmd,x1,y1,x2,y2,width=.4,color=BLACK){
  cmd.push(color.join(' ')+' RG '+width+' w '+x1+' '+y1+' m '+x2+' '+y2+' l S');
}
function box(cmd,x,y,w,h,fill,stroke=null,lineWidth=.5){
  if(fill)cmd.push(fill.join(' ')+' rg '+x+' '+y+' '+w+' '+h+' re f');
  if(stroke)cmd.push(stroke.join(' ')+' RG '+lineWidth+' w '+x+' '+y+' '+w+' '+h+' re S');
}
function text(cmd,value,x,y,size=6,font='F1',color=BLACK){
  const face=font==='F2'?activeFonts().bold:activeFonts().regular;
  cmd.push(color.join(' ')+' rg BT /'+font+' '+size+' Tf '+Number(x.toFixed(3))+
    ' '+Number(y.toFixed(3))+' Td <'+face.encode(value)+'> Tj ET');
}
function centered(cmd,value,center,y,size=6,font='F1'){
  text(cmd,value,center-estimateWidth(value,size)/2,y,size,font);
}
function right(cmd,value,x,y,size=6,font='F1'){
  text(cmd,value,x-estimateWidth(value,size),y,size,font);
}
function heading(cmd,title,top,width=W){
  box(cmd,X,top-7.5,width,7.5,YELLOW,BLACK,.45);
  text(cmd,title,X+2.5,top-5.3,5.3,'F2');
}
function rowText(cmd,value,x,y,width,base=5,font='F1',align='left'){
  const fitted=fitText(value,width-3,base,3.4);
  const tx=align==='right'?x+width-1-estimateWidth(fitted.text,fitted.size):
    align==='center'?x+(width-estimateWidth(fitted.text,fitted.size))/2:x+2;
  text(cmd,fitted.text,tx,y,fitted.size,font);
}
function formattedDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return value||'';
  const day=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(day.getTime()))return value;
  return new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(day);
}
function monthName(value){
  const n=Number(String(value||'').slice(5,7));
  return INDONESIAN_MONTHS[n-1]||'';
}
function displayBirth(profile){
  const d=profile.birthDate?formattedDate(profile.birthDate).replace(/^[A-Za-z]+, /,''):'';
  return [profile.birthPlace,d].filter(Boolean).join(', ').toUpperCase();
}
function monthYear(){return '';} // No semester/tahun ajaran can be inferred without school policy.

function drawTitle(cmd,continued=false){
  cmd.push('q 69 0 0 25 68 724 cm /Logo Do Q');
  centered(cmd,'LAPORAN PERKEMBANGAN BULANAN SISWA',X+W/2+8,743,7.7,'F2');
  centered(cmd,'GENIUS HOMESCHOOLING',X+W/2+8,734,7.4,'F2');
  if(continued)right(cmd,'LANJUTAN KBM',X+W,718,5.1,'F2');
}
function drawStudent(cmd,snapshot){
  const p=snapshot.profile||{},s=snapshot.student||{};
  const x=X,w=360,top=704,section=7.5,h=6.65;
  box(cmd,x,top-section,w,section,YELLOW,BLACK,.6);
  text(cmd,'DATA SISWA',x+3,top-5.2,5.3,'F2');
  const left=[
    ['NIS',p.nis],['NAMES',s.name],['DATE OF BIRTH',displayBirth(p)],
    ['CLASS',p.className],['GRADE',s.level],['PROGRAM',p.program],
    ['STATUS',s.isActive===true?'AKTIF':s.isActive===false?'NONAKTIF':''],
  ];
  const rightRows=[
    ['SEMESTER',''],['BULAN',monthName(snapshot.month)],['TAHUN',''],
    ['ORANG TUA/ WALI',p.guardianName],['NO HP',p.guardianPhone],
    ['ALAMAT',p.guardianAddress],['',''],
  ];
  const bodyTop=top-section;
  box(cmd,x,bodyTop-h*7,w,h*7,null,BLACK,.6);
  drawLine(cmd,x+181,bodyTop,x+181,bodyTop-h*7,.6);
  for(let i=0;i<7;i++){
    if(i%2===0)box(cmd,x,bodyTop-(i+1)*h,w,h,GREY);
    const baseline=bodyTop-(i+1)*h+2.1;
    const a=left[i],b=rightRows[i];
    rowText(cmd,a[0],x+8,baseline,75,4.45,i===6?'F2':'F2');
    text(cmd,':',x+84,baseline,4.3,'F2');
    rowText(cmd,a[1],x+90,baseline,90,4.5);
    if(b[0]){
      rowText(cmd,b[0],x+184,baseline,83,4.3,'F2');
      text(cmd,':',x+267,baseline,4.3,'F2');
      rowText(cmd,b[1],x+273,baseline,86,4.4,'F1');
    }
  }
}
function drawKBM(cmd,activities,continued=false,preferSingleLine=false){
  const top=continued?704:639;
  heading(cmd,continued?'A. LAPORAN KEGIATAN BELAJAR MENGAJAR (LANJUTAN)':
    'A. LAPORAN KEGIATAN BELAJAR MENGAJAR',top);
  const headerY=top-7.5,hh=8.1,rh=!continued&&activities.length>22?6.68:7.04;
  box(cmd,X,headerY-hh,W,hh,[1,1,1],BLACK,.55);
  const columnHeaders=['NO','HARI / TANGGAL','SESI','MAPEL','GURU','MATERI','KETERANGAN'];
  let xx=X;
  for(let i=0;i<A_COLS.length;i++){
    centered(cmd,columnHeaders[i],xx+A_COLS[i]/2,headerY-5.55,4.5,'F2');
    if(i>0)drawLine(cmd,xx,headerY,xx,headerY-hh,.3);
    xx+=A_COLS[i];
  }
  let y=headerY-hh;
  for(const [index,a] of activities.entries()){
    if(index%2===1)box(cmd,X,y-rh,W,rh,BLUE);
    let x=X;
    const cells=[
      String(a.num||index+1),
      formattedDate(a.date),a.session||'',
      a.subject||'',a.teacher||'',a.material||'',reportActivityRemark(a),
    ];
    for(let ci=0;ci<A_COLS.length;ci++){
      const width=A_COLS[ci];
      const value=cells[ci];
      const area=width-3;
      let lines=null;
      if(ci>=5){
        if(preferSingleLine){
          // A 6–7pt row cannot legibly fit two lines of 3–4pt text.
          // For long monthly reports, keep one readable line and print the
          // complete field in an appendix rather than squeezing its glyphs.
          const fitted=fitText(value,area,4.35,4.0);
          if(!fitted.clipped){
            text(cmd,fitted.text,x+1.5,y-5.0,fitted.size,'F1');
            lines=[fitted.text];
          }
        }else{
          for(const sz of [4.35,4.0,3.7,3.4]){
            lines=wrap(value,area,sz,2);
            if(lines){
              const baselines=lines.length===1?[y-5.0]:[y-3.0,y-6.0];
              lines.forEach((line,j)=>text(cmd,line,x+1.5,baselines[j],sz,'F1'));
              break;
            }
          }
        }
      }
      if(!lines){
        const font=ci===0?4.4:ci===1?4.2:ci===2?4.5:ci===5?4.2:4.55;
        const clipped=ci>0&&ci<5&&fitText(value,area,font,3.4).clipped;
        const display=ci>=5?'LAMPIRAN #'+(a.num||index+1)
          :clipped?(ci===2?'*':'LAMPIRAN #'+(a.num||index+1)):value;
        rowText(cmd,display,x,y-5.0,width,font,'F1',ci<=4?'center':'left');
      }
      x+=width;
    }
    y-=rh;
  }
  box(cmd,X,y,W,(headerY-hh)-y,null,BLACK,.62);
  return y;
}
function drawBC(cmd,snapshot){
  const top=455;
  const leftX=X,leftW=138;
  const rightX=212,rightW=104;
  const hh=9.5,sub=7.0,rowH=7.0;
  box(cmd,leftX,top-hh,leftW,hh,GREY,BLACK,.5);
  text(cmd,'B.',leftX+4,top-6.2,5.2,'F2');
  text(cmd,'KEHADIRAN (Entri Jurnal)',leftX+17,top-6.2,4.6,'F2');
  right(cmd,'JUMLAH',leftX+leftW-4,top-6.2,4.65,'F2');
  box(cmd,rightX,top-hh,rightW,hh,GREY,BLACK,.5);
  text(cmd,'C. ASPEK SIKAP',rightX+3,top-6.2,4.9,'F2');
  const counts=snapshot.journalEntryCounts||{};
  const vals=[['HADIR',counts.Hadir],['IZIN',counts.Izin],['SAKIT',counts.Sakit],
    ['ABSEN',counts.Alpa],['SKYPE',null],['INDEPENDENCE',null]];
  const grades=snapshot.attitudes||{};
  const aspects=[['KERAJINAN',grades.kerajinan],['KESOPANAN',grades.kesopanan],
    ['KEDISIPLINAN',grades.kedisiplinan],['TANGGUNG JAWAB',grades.tanggungJawab],
    ['TOLERANSI',grades.toleransi],['KOMUNIKASI',grades.komunikasi]];
  const y0=top-hh;
  box(cmd,leftX,y0-6*rowH,leftW,6*rowH,null,BLACK,.55);
  box(cmd,rightX,y0-sub-6*rowH,rightW,sub+6*rowH,null,BLACK,.55);
  box(cmd,rightX,y0-sub,rightW,sub,GREY,BLACK,.35);
  text(cmd,'INDIKATOR',rightX+3,y0-4.9,4.8,'F2');
  right(cmd,'NILAI',rightX+rightW-3,y0-4.9,4.8,'F2');
  drawLine(cmd,rightX+88,y0,rightX+88,y0-sub-6*rowH,.4);
  for(let i=0;i<6;i++){
    const y=y0-(i+1)*rowH+2.2;
    rowText(cmd,vals[i][0],leftX+24,y,56,4.9,'F1','center');
    text(cmd,':',leftX+85,y,4.7);
    right(cmd,vals[i][1]==null?'-':String(vals[i][1]),leftX+leftW-12,y,4.8);
    text(cmd,String(i+1),rightX+4,y-sub,4.5);
    rowText(cmd,aspects[i][0],rightX+13,y-sub,72,4.5);
    right(cmd,aspects[i][1]||'',rightX+rightW-5,y-sub,5.0);
  }
}
function drawCounselor(cmd,snapshot){
  heading(cmd,'D. CATATAN KONSELOR',384);
  const x=X,w=W,top=376,part=22;
  const counselor=includedCounselorNotes(snapshot.counselor);
  box(cmd,x,top-2*part,w,2*part,null,BLACK,.65);
  drawLine(cmd,x,top-part,x+w,top-part,.65);
  text(cmd,'1. Deskripsi Sikap',x+3,top-5.3,5.2,'F2');
  text(cmd,'2. Saran',x+3,top-part-5.3,5.2,'F2');
  const notes=[
    counselor.behaviorDescription||'',
    counselor.followUpPlan||'',
  ];
  notes.forEach((val,i)=>{
    const words=normalizeReportText(val);
    const lines=wrap(words,w-9,5.2,2)||wrap(words,w-9,4.2,2);
    if(!lines){
      text(cmd,'LIHAT LAMPIRAN - TEKS LENGKAP',x+4,top-i*part-12,4.8,'F2');
      return;
    }
    for(let j=0;j<Math.min(lines.length,2);j++){
      text(cmd,lines[j],x+4,top-i*part-12-j*6,4.8,'F1');
    }
  });
}
function drawSignatures(cmd){
  centered(cmd,'Konselor',X+59,312,5.2,'F2');
  centered(cmd,'Wali Kelas',X+308,312,5.2,'F2');
  drawLine(cmd,X+23,278,X+93,278,.5);
  drawLine(cmd,X+272,278,X+344,278,.5);
  centered(cmd,'Kepala Sekolah',X+W/2,251,5.2,'F2');
  drawLine(cmd,X+W/2-47,217,X+W/2+47,217,.5);
}
function makePage(snapshot,activities,pageIndex,pagesCount){
  const cmd=[];
  drawTitle(cmd,pageIndex>0);
  if(pageIndex===0){
    drawStudent(cmd,snapshot);
    drawKBM(cmd,activities,false,(snapshot.activities||[]).length>24);
    drawBC(cmd,snapshot);
    drawCounselor(cmd,snapshot);
    drawSignatures(cmd);
  }else{
    drawKBM(cmd,activities,true,(snapshot.activities||[]).length>24);
  }
  text(cmd,'DRAF INTERNAL - TIDAK UNTUK ORANG TUA',X,185,4.5,'F1',[.42,.42,.42]);
  if(pagesCount>1)right(cmd,'Halaman '+(pageIndex+1)+' / '+pagesCount,X+W,185,4.4);
  return cmd.join('\n');
}

function decodePngLogo(){
  const png=Buffer.from(REPORT_BRAND_LOGO_PNG,'base64');
  if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')
    throw new Error('REPORT_LOGO_INVALID_PNG');
  let width=0,height=0,bit=0,color=0,p=8;const idat=[];
  while(p+12<=png.length){
    const n=png.readUInt32BE(p),kind=png.toString('ascii',p+4,p+8);
    const data=png.subarray(p+8,p+8+n);p+=12+n;
    if(kind==='IHDR'){
      width=data.readUInt32BE(0);height=data.readUInt32BE(4);bit=data[8];color=data[9];
    }
    if(kind==='IDAT')idat.push(data);
    if(kind==='IEND')break;
  }
  if(width<1||height<1||width>1400||height>1400||bit!==8||color!==6)
    throw new Error('REPORT_LOGO_UNSUPPORTED_PNG');
  const bpp=4,stride=width*bpp,raw=inflateSync(Buffer.concat(idat));
  if(raw.length!==height*(stride+1))throw new Error('REPORT_LOGO_PNG_ROWS');
  let off=0,previous=Buffer.alloc(stride),current=Buffer.alloc(stride);
  const rgb=Buffer.alloc(width*height*3);
  for(let y=0;y<height;y++){
    const filter=raw[off++];
    for(let x=0;x<stride;x++){
      const value=raw[off++],a=x>=bpp?current[x-bpp]:0,b=previous[x],c=x>=bpp?previous[x-bpp]:0;
      let pred=0;
      if(filter===1)pred=a;
      else if(filter===2)pred=b;
      else if(filter===3)pred=Math.floor((a+b)/2);
      else if(filter===4){
        const p0=a+b-c,pa=Math.abs(p0-a),pb=Math.abs(p0-b),pc=Math.abs(p0-c);
        pred=pa<=pb&&pa<=pc?a:pb<=pc?b:c;
      }else if(filter!==0)throw new Error('REPORT_LOGO_PNG_FILTER');
      current[x]=(value+pred)&255;
    }
    for(let x=0;x<width;x++){
      const p0=4*x,alpha=current[p0+3],out=(y*width+x)*3;
      for(let k=0;k<3;k++){
        rgb[out+k]=Math.round((current[p0+k]*alpha+255*(255-alpha))/255);
      }
    }
    const swap=previous;previous=current;current=swap;
  }
  return {width,height,data:deflateSync(rgb)};
}

// Shared low-level PDF object serializer; draft-only callers own security gates.
// This exporter retains its original output; M-030 uses a separate prototype.
export function serializeDraftPdfStreams(streams,fonts){
  const img=decodePngLogo();
  const children=streams.map((_,i)=>16+i*2);
  const total=15+streams.length*2;
  const objects=new Array(total+1);
  objects[1]=Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');
  objects[2]=Buffer.from('<< /Type /Pages /Kids ['+children.map(id=>id+' 0 R').join(' ')+'] /Count '+streams.length+' >>');
  fonts.regular.pdfObjects(3).forEach((object,i)=>objects[3+i]=object);
  fonts.bold.pdfObjects(9).forEach((object,i)=>objects[9+i]=object);
  objects[15]=Buffer.concat([
    Buffer.from('<< /Type /XObject /Subtype /Image /Width '+img.width+' /Height '+img.height+
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length '+img.data.length+' >>\nstream\n'),
    img.data,Buffer.from('\nendstream')
  ]);
  for(let i=0;i<streams.length;i++){
    objects[16+i*2]=Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+PAGE_W+' '+PAGE_H+'] /Resources << /Font << /F1 3 0 R /F2 9 0 R /F3 3 0 R >> /XObject << /Logo 15 0 R >> >> /Contents '+(17+i*2)+' 0 R >>');
    const data=Buffer.from(streams[i],'ascii');
    objects[17+i*2]=Buffer.concat([
      Buffer.from('<< /Length '+data.length+' >>\nstream\n'),
      data,Buffer.from('\nendstream')
    ]);
  }
  const out=[Buffer.from('%PDF-1.4\n')],offsets=[0];let length=out[0].length;
  for(let i=1;i<objects.length;i++){
    offsets[i]=length;
    const blob=Buffer.concat([Buffer.from(i+' 0 obj\n'),objects[i],Buffer.from('\nendobj\n')]);
    out.push(blob);length+=blob.length;
  }
  const xref=length;
  out.push(Buffer.from('xref\n0 '+objects.length+'\n0000000000 65535 f \n'));
  for(let i=1;i<objects.length;i++)
    out.push(Buffer.from(String(offsets[i]).padStart(10,'0')+' 00000 n \n'));
  out.push(Buffer.from('trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n'));
  return Buffer.concat(out);
}

export function buildDraftPdf(snapshot){
  if(snapshot?.reportType!=='internal_preview'||snapshot?.finalized!==false||snapshot?.issuable!==false)
    throw new Error('DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW');
  const previous=currentPdfFonts;
  currentPdfFonts=createReportPdfFonts();
  try{
    const all=Array.isArray(snapshot.activities)?snapshot.activities:[];
    const first=all.slice(0,24).map((row,i)=>({...row,num:i+1}));
    const pages=[first];
    for(let i=24;i<all.length;i+=43)
      pages.push(all.slice(i,i+43).map((row,j)=>({...row,num:i+j+1})));
    const appendices=fullTextAppendixGroups(snapshot,all);
    const pageCount=pages.length+appendices.length;
    const streams=pages.map((page,i)=>makePage(snapshot,page,i,pageCount));
    for(const [i,lines] of appendices.entries())
      streams.push(appendixPage(lines,pages.length+i,pageCount));
    return serializeDraftPdfStreams(streams,currentPdfFonts);
  }finally{
    currentPdfFonts=previous;
  }
}
