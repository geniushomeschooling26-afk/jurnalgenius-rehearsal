import { inflateSync } from 'node:zlib';
import { REPORT_BRAND_LOGO_PNG } from './reportBrandLogoData.js';
import { reportActivityRemark } from './reportActivityRemark.js';
import {includedCounselorNotes} from './counselorParentDraftPolicy.js';
import { STYLE_ZLIB_B64, META_ZLIB_B64, THEME_ZLIB_B64 } from './reportBlankoStyleAssets.js';

// Generated from a style-only model of the blanko's REPORT worksheet (B2:P81).
// Never packages data, formulas, names, signatures, or other sheets from the
// source workbook. The exported archive remains an internal draft, not issuable.
const template=JSON.parse(inflateSync(Buffer.from(META_ZLIB_B64,'base64')).toString('utf8'));
const XML_NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const MONTHS=['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI',
  'AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];

function esc(v) {
  return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
}
function letters(n){let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
function day(value) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value??'')))return value||'';
  const d=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(d.getTime()))return value;
  return new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',
    year:'numeric',timeZone:'UTC'}).format(d);
}
function birth(p){
  if(!p.birthDate)return String(p.birthPlace||'').toUpperCase();
  const d=new Date(p.birthDate+'T00:00:00Z');
  const birthDay=Number.isFinite(d.getTime())
    ?new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',
      timeZone:'UTC'}).format(d):p.birthDate;
  return [p.birthPlace,birthDay].filter(Boolean).join(', ').toUpperCase();
}
function crc32(buffer){
  let c=0xffffffff;
  for(const b of buffer){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
  return (c^0xffffffff)>>>0;
}
function zipEntries(entries){
  const local=[],central=[];let offset=0;
  for(const [path,payload] of entries){
    const name=Buffer.from(path,'utf8');
    const data=Buffer.isBuffer(payload)?payload:Buffer.from(payload,'utf8');
    const crc=crc32(data);
    const header=Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50,0);
    header.writeUInt16LE(20,4);
    header.writeUInt32LE(crc,14);
    header.writeUInt32LE(data.length,18);
    header.writeUInt32LE(data.length,22);
    header.writeUInt16LE(name.length,26);
    local.push(header,name,data);
    const entry=Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50,0);
    entry.writeUInt16LE(20,4);
    entry.writeUInt16LE(20,6);
    entry.writeUInt32LE(crc,16);
    entry.writeUInt32LE(data.length,20);
    entry.writeUInt32LE(data.length,24);
    entry.writeUInt16LE(name.length,28);
    entry.writeUInt32LE(offset,42);
    central.push(entry,name);
    offset+=header.length+name.length+data.length;
  }
  const l=Buffer.concat(local),c=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(entries.length,8);
  end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(c.length,12);
  end.writeUInt32LE(l.length,16);
  return Buffer.concat([l,c,end]);
}
function wrappedStyles(){
  const original=inflateSync(Buffer.from(STYLE_ZLIB_B64,'base64')).toString('utf8');
  const match=original.match(/<cellXfs count="(\d+)">/);
  if(!match)throw new Error('REPORT_BLANKO_STYLE_INVALID');
  const index=Number(match[1]);
  // The original REPORT alternates white and blue KBM stripes. When a row
  // grows to fit wrapped text, every text column needs the SAME vertical
  // alignment, otherwise Mapel/Guru float above Materi/Keterangan.
  // Keep the blanko's own font, fills and border styles per stripe.
  const styleFor=(fill,border,horizontal)=>
    '<xf numFmtId="0" fontId="22" fillId="'+fill+'" borderId="'+border
    +'" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">'
    +'<alignment horizontal="'+horizontal+'" vertical="center" wrapText="1"/></xf>';
  const withWrap=[
    '<xf numFmtId="0" fontId="0" fillId="2" borderId="4" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    styleFor(0,8,'center'), // white Mapel/Guru
    styleFor(0,8,'left'),   // white Materi/Keterangan
    styleFor(4,0,'center'), // blue Mapel/Guru
    styleFor(4,0,'left'),   // blue Materi/Keterangan
  ].join('');
  const xml=original.replace(match[0],'<cellXfs count="'+(index+5)+'">')
    .replace('</cellXfs>',withWrap+'</cellXfs>');
  return {xml,note:index,activity:index+1,activityNarrative:index+2,
    activityEven:index+3,activityEvenNarrative:index+4};
}
function worksheet(snapshot,wrapStyles){
  const s=snapshot.student||{},p=snapshot.profile||{};
  // Only submitted counselor notes (plus historical verified) appear in internal drafts.
  // This is an independent gate even for old or malformed archive snapshots.
  const co=includedCounselorNotes(snapshot.counselor);
  const attitudes=snapshot.attitudes||{},counts=snapshot.journalEntryCounts||{};
  const activities=Array.isArray(snapshot.activities)?snapshot.activities:[];
  const n=Math.max(21,activities.length);
  const extra=n-21;
  const shift=row=>row>=40?row+extra:row;
  const rows=new Map(),merges=new Set();
  const appendices=[];
  // Excel limits each cell to 32,767 characters and cannot display unbounded
  // wrapped narrative in a single row. Keep a fully readable continuation
  // WITHIN REPORT, rather than silently clipping the official draft.
  function displayOrAppendix(value,label,limit){
    const raw=String(value??'');
    if([...raw].length<=limit)return raw;
    appendices.push({label,text:raw});
    return 'LIHAT LAMPIRAN TEKS LENGKAP - '+label;
  }
  function chunks(value,max=120){
    // Array.from avoids cutting a UTF-16 surrogate pair in half.
    const chars=Array.from(String(value));
    const out=[];
    for(let i=0;i<chars.length;i+=max)out.push(chars.slice(i,i+max).join(''));
    return out.length?out:[''];
  }
  function use(row,col,style){
    if(!rows.has(row))rows.set(row,new Map());
    const target=rows.get(row);
    if(!target.has(col))target.set(col,{style:Number(style)||0,value:''});
    return target.get(col);
  }
  function cell(col,row,value,style){
    const c=use(row,col,style??0);
    // Last-resort protection for any field not handled by displayOrAppendix.
    const raw=String(value??'');
    c.value=[...raw].length>32767
      ?displayOrAppendix(raw,'Sel '+letters(col)+row,32767):value??'';
    if(style!==undefined)c.style=style;
  }
  const colIndex=x=>[...x].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
  for(const [raw,columns] of Object.entries(template.s)){
    let base=Number(raw),target=shift(base);
    if(base===39&&extra>0)target=39; // interior style; bottom copied below.
    for(const [index,style] of Object.entries(base===39&&extra>0?(template.s['38']||{}):columns))
      use(target,Number(index),style);
  }
  if(extra>0){
    for(let i=0;i<extra;i++){
      const dest=40+i,source=i%2===0?20:21;
      for(const [index,style] of Object.entries(template.s[String(source)]||{}))
        use(dest,Number(index),style);
    }
    for(const [index,style] of Object.entries(template.s['39']||{}))
      use(39+extra,Number(index),style);
  }
  for(const merge of template.m){
    const [a,b]=merge.split(':');
    const rowA=Number(a.match(/\d+/)[0]),rowB=Number(b.match(/\d+/)[0]);
    const colA=a.match(/[A-Z]+/)[0],colB=b.match(/[A-Z]+/)[0];
    merges.add(colA+shift(rowA)+':'+colB+shift(rowB));
  }
  for(let i=0;i<extra;i++){
    const row=40+i;
    merges.add('H'+row+':M'+row);
    merges.add('N'+row+':P'+row);
  }

  // Keep the original section positions. The counselor boxes are merged
  // horizontally for reliable text wrapping in Excel.
  merges.add('B'+shift(56)+':P'+shift(58));
  merges.add('B'+shift(60)+':P'+shift(62));

  cell(2,2,'LAPORAN PERKEMBANGAN BULANAN SISWA');
  cell(2,3,'GENIUS HOMESCHOOLING');
  cell(2,6,'DATA SISWA');
  const left=[
    ['NIS',p.nis],['NAMES',s.name],['DATE OF BIRTH',birth(p)],
    ['CLASS',p.className],['GRADE',s.level],['PROGRAM',p.program],
    ['STATUS',s.isActive===true?'AKTIF':s.isActive===false?'NONAKTIF':''],
  ];
  const right=[
    ['SEMESTER',''],['BULAN',MONTHS[Number(String(snapshot.month||'').slice(5,7))-1]||''],
    ['TAHUN',''],['ORANG TUA/ WALI',p.guardianName],['NO HP',p.guardianPhone],
    ['ALAMAT',p.guardianAddress],['',''],
  ];
  for(let i=0;i<7;i++){
    const r=7+i;
    cell(3,r,left[i][0]);cell(4,r,':');cell(5,r,left[i][1]);
    if(right[i][0]){
      cell(9,r,right[i][0]);cell(12,r,':');cell(13,r,right[i][1]);
    }
  }

  cell(2,17,'A. LAPORAN KEGIATAN BELAJAR MENGAJAR');
  for(const [col,label] of [[2,'NO'],[3,'HARI / TANGGAL'],[4,'SESI'],[5,'MAPEL'],
    [6,'GURU'],[8,'MATERI'],[14,'KETERANGAN']])cell(col,18,label);
  for(let i=0;i<activities.length;i++){
    const a=activities[i],r=19+i;
    cell(2,r,String(i+1));
    cell(3,r,day(a.date));
    cell(4,r,a.session||'');
    const remark=reportActivityRemark(a);
    const needsWrap=String(a.subject||'').length>18||String(a.teacher||'').length>9
      ||String(a.material||'').length>78||String(remark).length>70;
    const labelStyle=needsWrap?(i%2===0?wrapStyles.activity:wrapStyles.activityEven):undefined;
    const narrativeStyle=needsWrap
      ?(i%2===0?wrapStyles.activityNarrative:wrapStyles.activityEvenNarrative):undefined;
    cell(5,r,displayOrAppendix(a.subject||'','KBM '+(i+1)+' MAPEL',120),labelStyle);
    cell(6,r,displayOrAppendix(a.teacher||'','KBM '+(i+1)+' GURU',120),labelStyle);
    cell(8,r,displayOrAppendix(a.material||'','KBM '+(i+1)+' MATERI',450),narrativeStyle);
    cell(14,r,displayOrAppendix(remark,'KBM '+(i+1)+' KETERANGAN',450),narrativeStyle);
  }

  const at=r=>r+extra;
  cell(2,at(43),'B.');
  cell(3,at(43),'KEHADIRAN (Entri Jurnal)');
  cell(5,at(43),'JUMLAH');
  cell(7,at(43),'C. ASPEK SIKAP');
  cell(11,at(43),'NILAI');
  cell(8,at(44),'INDIKATOR');
  const status=[['HADIR',counts.Hadir],['IZIN',counts.Izin],['SAKIT',counts.Sakit],
    ['ABSEN',counts.Alpa],['SKYPE',null],['INDEPENDENCE',null]];
  const aspects=[['KERAJINAN',attitudes.kerajinan],['KESOPANAN',attitudes.kesopanan],
    ['KEDISIPLINAN',attitudes.kedisiplinan],['TANGGUNG JAWAB',attitudes.tanggungJawab],
    ['TOLERANSI',attitudes.toleransi],['KOMUNIKASI',attitudes.komunikasi]];
  for(let i=0;i<6;i++){
    const sr=at(44+i),ar=at(45+i);
    cell(3,sr,status[i][0]);cell(4,sr,':');
    cell(5,sr,status[i][1]==null?'-':String(status[i][1]));
    cell(7,ar,String(i+1));cell(8,ar,aspects[i][0]);cell(11,ar,aspects[i][1]||'');
  }

  cell(2,at(54),'D. CATATAN KONSELOR');
  cell(2,at(55),'1. Deskripsi Sikap');
  cell(2,at(56),displayOrAppendix(co.behaviorDescription||'','DESKRIPSI SIKAP KONSELOR',550),wrapStyles.note);
  cell(2,at(59),'2. Saran');
  cell(2,at(60),displayOrAppendix(co.followUpPlan||'','SARAN KONSELOR',550),wrapStyles.note);
  cell(3,at(66),'Konselor');
  cell(13,at(66),'Wali Kelas');
  cell(6,at(75),'Kepala Sekolah');
  cell(2,at(83),'DRAF INTERNAL - TIDAK UNTUK ORANG TUA',44);
  merges.add('B'+at(83)+':P'+at(83));
  for(let col=3;col<=16;col++)use(at(83),col,44);
  // Remove any inherited names: the only named signatures are role labels.
  // Overflow is placed after (not over) the blanko signature block. No second
  // worksheet, no overwritten school layout and no fabricated signatures.
  let appendixRow=at(86);
  for(const entry of appendices){
    cell(2,appendixRow,'LAMPIRAN TEKS LENGKAP - DRAF INTERNAL - '+entry.label,44);
    merges.add('B'+appendixRow+':P'+appendixRow);
    appendixRow++;
    for(const part of chunks(entry.text)){
      cell(2,appendixRow,part,wrapStyles.note);
      merges.add('B'+appendixRow+':P'+appendixRow);
      appendixRow++;
    }
    appendixRow++;
  }
  const colxml=Object.entries({11:5.7265625,12:5.7265625,...template.w}).map(([c,w])=>
    '<col min="'+c+'" max="'+c+'" width="'+Number(w).toFixed(6)+'" customWidth="1"/>').join('');
  const htmlRows=[];
  for(const [rowId,items] of [...rows].sort((a,b)=>a[0]-b[0])){
    const attributes=['r="'+rowId+'"'];
    const originalRow=rowId>=40+extra?rowId-extra:rowId;
    const h=rowId>=40&&rowId<40+extra?null:template.h[String(originalRow)];
    if(h && !(rowId>=19&&rowId<=18+activities.length))
      attributes.push('ht="'+h+'" customHeight="1"');
    if(rowId>=19&&rowId<=18+activities.length){
      const a=activities[rowId-19]||{};
      const shown=rows.get(rowId);
      const size=Math.max(Math.ceil(String(shown?.get(5)?.value||'').length/17)*12,
        Math.ceil(String(shown?.get(6)?.value||'').length/9)*12,
        Math.ceil(String(shown?.get(8)?.value||'').length/68)*13,
        Math.ceil(String(shown?.get(14)?.value||'').length/66)*13);
      if(size>16)attributes.push('ht="'+Math.min(160,Math.max(24,size+4))+'" customHeight="1"');
    }
    if(rowId===at(56)||rowId===at(60)){
      const original=rowId===at(56)?co.behaviorDescription:co.followUpPlan;
      const value=[...String(original||'')].length>550
        ?'LIHAT LAMPIRAN TEKS LENGKAP':original;
      const height=Math.min(220,Math.max(43,Math.ceil(String(value||'').length/100)*16+12));
      attributes.push('ht="'+height+'" customHeight="1"');
    }
    if(rowId>=at(86)&&appendices.length){
      attributes.push('ht="'+(items.get(2)?.style===44?'25':'29')+'" customHeight="1"');
    }
    const cells=[...items.entries()].sort((a,b)=>a[0]-b[0]).map(([col,raw])=>{
      const ref=letters(col)+rowId;
      const value=String(raw.value??'');
      if([...value].length>32767)throw new Error('REPORT_XLSX_CELL_TOO_LONG');
      const style=raw.style||0;
      if(!value)return '<c r="'+ref+'" s="'+style+'"/>';
      return '<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+esc(value)+'</t></is></c>';
    }).join('');
    htmlRows.push('<row '+attributes.join(' ')+'>'+cells+'</row>');
  }
  const finalRow=appendices.length?Math.max(at(84),appendixRow-1):at(84);
  const cleanMerges=[...merges].filter(ref=>{
    const [a,b]=ref.split(':');
    return colIndex(a.match(/[A-Z]+/)[0])<=16&&colIndex(b.match(/[A-Z]+/)[0])<=16;
  });
  const body='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    +'<worksheet xmlns="'+XML_NS+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    +'<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    +'<dimension ref="B2:P'+finalRow+'"/>'
    +'<sheetViews><sheetView showGridLines="0" zoomScale="92" workbookViewId="0"/></sheetViews>'
    +'<sheetFormatPr defaultRowHeight="14.5"/>'
    +'<cols>'+colxml+'</cols><sheetData>'+htmlRows.join('')+'</sheetData>'
    +'<mergeCells count="'+cleanMerges.length+'">'+cleanMerges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells>'
    +'<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
    +'<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>'
    // Repeated print classification even when the one-sheet REPORT spans pages.
    +'<headerFooter><oddFooter>&amp;C DRAF INTERNAL - TIDAK UNTUK ORANG TUA</oddFooter></headerFooter>'
    +'<drawing r:id="rId1"/>'
    +'</worksheet>';
  return {xml:body,finalRow};
}
const drawing='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
 +'<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"'
 +' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
 +' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
 +'<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>2</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
 +'<xdr:to><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
 +'<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Genius Homeschooling Logo"/><xdr:cNvPicPr/></xdr:nvPicPr>'
 +'<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
 +'<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>';

export function buildBlankoReportXlsx(snapshot){
  if(snapshot?.reportType!=='internal_preview'||snapshot?.issuable!==false||snapshot?.finalized!==false)
    throw new Error('DRAFT_EXPORT_REQUIRES_INTERNAL_PREVIEW');
  const style=wrappedStyles();
  const {xml,finalRow}=worksheet(snapshot,style);
  const types='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    +'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    +'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    +'<Default Extension="xml" ContentType="application/xml"/>'
    +'<Default Extension="png" ContentType="image/png"/>'
    +'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    +'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    +'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    +'<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
    +'<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'
    +'</Types>';
  const theme=inflateSync(Buffer.from(THEME_ZLIB_B64,'base64')).toString('utf8');
  const workbook='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
   +'<workbook xmlns="'+XML_NS+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
   +'<sheets><sheet name="REPORT" sheetId="1" r:id="rId1"/></sheets>'
   +'<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">REPORT!$B$2:$P$'+finalRow+'</definedName></definedNames>'
   +'</workbook>';
  return zipEntries([
    ['[Content_Types].xml',types],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',workbook],
    ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml',xml],
    ['xl/worksheets/_rels/sheet1.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'],
    ['xl/drawings/drawing1.xml',drawing],
    ['xl/drawings/_rels/drawing1.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/brand.png"/></Relationships>'],
    ['xl/media/brand.png',Buffer.from(REPORT_BRAND_LOGO_PNG,'base64')],
    ['xl/styles.xml',style.xml],
    ['xl/theme/theme1.xml',theme],
  ]);
}
