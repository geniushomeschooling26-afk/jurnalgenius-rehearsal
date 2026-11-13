// M-143E3B3 candidate only: deterministic fixed-slot Google Sheets API request/readback.
// No scheduler, automatic credentials, spreadsheet discovery, or legacy fallback.
import {decodeProjection,expectedReceipt} from './sheetProjectionM143.js';
export const SLOT_ROWS=134,SLOT_COLS=12,SLOT_CAPACITY=500,GRID_ROWS=SLOT_ROWS*SLOT_CAPACITY;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,ID=/^[A-Za-z0-9_-]{20,100}$/;
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const int=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const reject=code=>{throw Error(code);};
export function validateDestination(d,e){
 if(!exact(d,'digest,jobId,journalId,revision,sheetId,slot,spreadsheetId,success')||d.success!==true||d.jobId!==e.jobId||d.journalId!==e.journalId||d.revision!==e.revision||d.digest!==e.digest||typeof d.spreadsheetId!=='string'||!ID.test(d.spreadsheetId)||!int(d.sheetId,2147483647)||!int(d.slot,SLOT_CAPACITY-1))reject('SHEET_DESTINATION_INVALID');
 return d;
}
function chunks(raw){const out=[];let i=0;while(i<raw.length){let end=Math.min(i+30000,raw.length);if(end<raw.length&&raw.charCodeAt(end-1)>=0xD800&&raw.charCodeAt(end-1)<=0xDBFF)end--;out.push(raw.slice(i,end));i=end;}if(out.length<1||out.length>32)reject('SHEET_CHUNK_LIMIT');return out;}
const cell=v=>{
 if(v===null||v==='')return {};
 if(typeof v==='string'){if(v.length>40000)reject('SHEET_CELL_LIMIT');return {userEnteredValue:{stringValue:v}};}
 if(typeof v==='number'&&Number.isFinite(v))return {userEnteredValue:{numberValue:v}};
 return reject('SHEET_CELL_INVALID');
};
const row=values=>({values:Array.from({length:SLOT_COLS},(_,i)=>cell(values[i]??null))});
export function buildSheetSlot(e,d){
 const p=decodeProjection(e);validateDestination(d,e);const parts=chunks(e.payload);
 const rows=Array.from({length:SLOT_ROWS},()=>row([]));
 rows[0]=row(['jg-sheet-slot-v1',e.jobId,e.journalId,e.revision,e.digest,e.jobId,p.students.length,parts.length,p.date,p.teacher.name,p.subject.name,p.sessionKey]);
 rows[1]=row(['material',p.material,p.teacher.id,p.subject.id]);
 p.students.forEach((s,i)=>{rows[2+i]=row(['member',s.studentId,s.code,s.name,s.category,s.level,s.attendance,s.attendanceNote,s.score,s.academicNote,s.attitudeNote]);});
 parts.forEach((part,i)=>{rows[102+i]=row(['payload',i,part]);});
 const range={sheetId:d.sheetId,startRowIndex:d.slot*SLOT_ROWS,endRowIndex:(d.slot+1)*SLOT_ROWS,startColumnIndex:0,endColumnIndex:SLOT_COLS};
 const body={requests:[{updateCells:{range,rows,fields:'userEnteredValue'}}],includeSpreadsheetInResponse:false};
 if(Buffer.byteLength(JSON.stringify(body),'utf8')>2000000)reject('SHEET_BATCH_LIMIT');
 return {range,rows,body};
}
function value(c){
 if(c===undefined||c===null)return null;
 if(typeof c!=='object'||Array.isArray(c))reject('SHEET_READBACK_INVALID');
 if(Object.keys(c).length===0)return null;
 if(!exact(c,'userEnteredValue'))reject('SHEET_READBACK_INVALID');
 const v=c.userEnteredValue;if(v===null)return null;if(typeof v!=='object'||Array.isArray(v))reject('SHEET_READBACK_INVALID');if(Object.keys(v).length===0)return null;
 if(exact(v,'stringValue')&&typeof v.stringValue==='string')return v.stringValue===''?null:v.stringValue;
 if(exact(v,'numberValue')&&typeof v.numberValue==='number'&&Number.isFinite(v.numberValue))return v.numberValue;
 return reject('SHEET_READBACK_INVALID');
}
function matrix(rows){
 if(!Array.isArray(rows)||rows.length>SLOT_ROWS)reject('SHEET_READBACK_INVALID');
 return Array.from({length:SLOT_ROWS},(_,i)=>{
  const r=rows[i];if(r!==undefined&&!exact(r,'values')&&!(r&&Object.keys(r).length===0))reject('SHEET_READBACK_INVALID');
  const cells=r?.values??[];if(!Array.isArray(cells)||cells.length>SLOT_COLS)reject('SHEET_READBACK_INVALID');
  return Array.from({length:SLOT_COLS},(_,j)=>value(cells[j]));
 });
}
export function decodeSheetSlot(rows,d){
 const values=matrix(rows);if(values.every(r=>r.every(x=>x===null)))return null;
 const h=values[0];if(h[0]!=='jg-sheet-slot-v1'||!UUID.test(h[1]||'')||!UUID.test(h[2]||'')||!int(h[3],2147483647)||h[5]!==h[1]||!int(h[7],32)||h[7]===0)reject('SHEET_SLOT_CORRUPT');
 let raw='';for(let i=0;i<h[7];i++){const r=values[102+i];if(r[0]!=='payload'||r[1]!==i||typeof r[2]!=='string')reject('SHEET_SLOT_CORRUPT');raw+=r[2];}
 const e={jobId:h[1],journalId:h[2],revision:h[3],digest:h[4],payload:raw};
 const actual={...d,success:true,jobId:e.jobId,journalId:e.journalId,revision:e.revision,digest:e.digest};
 const rebuilt=buildSheetSlot(e,actual);
 if(JSON.stringify(values)!==JSON.stringify(matrix(rebuilt.rows)))reject('SHEET_SLOT_CORRUPT');
 return e;
}
export function latestSheetProjections(slots){
 const latest=new Map(),seen=new Set(),revisions=new Set();
 for(const {rows,destination} of slots){const key=destination.spreadsheetId+':'+destination.sheetId+':'+destination.slot;if(seen.has(key))reject('SHEET_DUPLICATE_SLOT');seen.add(key);
  const e=decodeSheetSlot(rows,destination);if(!e)continue;
  const revisionKey=e.journalId+':'+e.revision;if(revisions.has(revisionKey))reject('SHEET_DUPLICATE_REVISION');revisions.add(revisionKey);const old=latest.get(e.journalId);
  if(!old||old.revision<e.revision)latest.set(e.journalId,e);
 }
 return [...latest.values()].sort((a,b)=>a.journalId.localeCompare(b.journalId)).map(decodeProjection);
}
async function boundedJson(r,limit){
 if(!r||r.status!==200||r.ok!==true||r.redirected||!/^application\/json(?:\s*;.*)?$/i.test(r.headers?.get('content-type')||'')||!r.body?.getReader)reject('SHEET_HTTP_INVALID');
 const reader=r.body.getReader();let n=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();reject('SHEET_RESPONSE_LIMIT');}parts.push(Buffer.from(value));}return JSON.parse(Buffer.concat(parts).toString('utf8'));}finally{reader.releaseLock();}
}
export function createGoogleSheetDelivery({mode,spreadsheetId,sheetId,getAccessToken,fetchImpl}){
 if(mode!=='isolated-candidate'||typeof spreadsheetId!=='string'||!ID.test(spreadsheetId)||!int(sheetId,2147483647)||typeof getAccessToken!=='function'||typeof fetchImpl!=='function')reject('SHEET_TRANSPORT_BLOCKED');
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+spreadsheetId;
 async function post(suffix,body,limit,signal){
  signal?.throwIfAborted();
  const tokenSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(2000)]):AbortSignal.timeout(2000);
  const token=await getAccessToken({signal:tokenSignal});
  tokenSignal.throwIfAborted();if(typeof token!=='string'||token.length<20||token.length>4096||!/^[A-Za-z0-9._~+\/=-]+$/.test(token))reject('SHEET_AUTH_INVALID');
  const r=await fetchImpl(base+suffix,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(8000)]):AbortSignal.timeout(8000)});
  signal?.throwIfAborted();
  const value=await boundedJson(r,limit);
  signal?.throwIfAborted();return value;
 }
 async function read(range,signal){
  const fields='spreadsheetId,sheets(properties(sheetId,gridProperties(rowCount,columnCount)),data(startRow,startColumn,rowData(values(userEnteredValue))))';
  const r=await post(':getByDataFilter?fields='+encodeURIComponent(fields),{dataFilters:[{gridRange:range}],includeGridData:true},4000000,signal);
  const s=r?.sheets?.[0],p=s?.properties,g=s?.data?.[0];
  if(r?.spreadsheetId!==spreadsheetId||r.sheets.length!==1||p?.sheetId!==sheetId||p.gridProperties?.rowCount!==GRID_ROWS||p.gridProperties?.columnCount!==SLOT_COLS||s.data?.length!==1||(g?.startRow??0)!==range.startRowIndex||(g?.startColumn??0)!==0)reject('SHEET_BINDING_INVALID');
  return g.rowData??[];
 }
 return async (e,d,{signal}={})=>{
  signal?.throwIfAborted();
  validateDestination(d,e);if(d.spreadsheetId!==spreadsheetId||d.sheetId!==sheetId)reject('SHEET_BINDING_INVALID');
  const {range,rows,body}=buildSheetSlot(e,d);
  const same=r=>JSON.stringify(matrix(r))===JSON.stringify(matrix(rows));
  const before=await read(range,signal);
  if(!same(before)){
   if(decodeSheetSlot(before,d)!==null)reject('SHEET_SLOT_CONFLICT');
   const reply=await post(':batchUpdate',body,16384,signal);
   if(reply?.spreadsheetId!==spreadsheetId||!Array.isArray(reply.replies)||reply.replies.length!==1||!exact(reply.replies[0],''))reject('SHEET_BATCH_REPLY_INVALID');
   if(!same(await read(range,signal)))reject('SHEET_READBACK_MISMATCH');
  }
  signal?.throwIfAborted();
  return new Response(JSON.stringify(expectedReceipt(e)),{status:200,headers:{'Content-Type':'application/json'}});
 };
}
