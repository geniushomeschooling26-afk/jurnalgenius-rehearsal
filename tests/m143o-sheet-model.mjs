import assert from 'node:assert/strict';import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createGoogleSheetDelivery,SLOT_ROWS,SLOT_COLS,GRID_ROWS} from '../server/api/_lib/sheetSlotM143.js';
export const spreadsheetId='synthetic-only-sheet-000000000001',sheetId=123456,token='synthetic-oauth-token-0000000000001';
const json=v=>new Response(JSON.stringify(v),{status:200,headers:{'Content-Type':'application/json'}});
export function model(file){
 let writes=0,lose=false,wrong=false;
 const load=()=>JSON.parse(readFileSync(file,'utf8'));
 const save=v=>{writeFileSync(file+'.tmp',JSON.stringify(v));renameSync(file+'.tmp',file);};
 const fetchImpl=async(url,opt)=>{
  assert.ok(url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/'+spreadsheetId+':'));assert.equal(opt.redirect,'error');assert.equal(opt.headers.Authorization,'Bearer '+token);assert.equal(opt.method,'POST');assert.ok(opt.signal);opt.signal.throwIfAborted();
  const b=JSON.parse(opt.body);
  if(url.includes(':getByDataFilter')){
   const r=b.dataFilters[0].gridRange,slot=r.startRowIndex/SLOT_ROWS;assert.equal(r.sheetId,sheetId);assert.equal(r.endRowIndex-r.startRowIndex,SLOT_ROWS);assert.equal(r.endColumnIndex,SLOT_COLS);
   return json({spreadsheetId,sheets:[{properties:{sheetId,gridProperties:{rowCount:wrong?1:GRID_ROWS,columnCount:SLOT_COLS}},data:[{startRow:r.startRowIndex,startColumn:0,rowData:load()[slot]||[]}]}]});
  }
  assert.ok(url.endsWith(':batchUpdate'));const u=b.requests[0].updateCells;assert.equal(b.requests.length,1);assert.equal(u.fields,'userEnteredValue');assert.equal(u.rows.length,SLOT_ROWS);
  const v=load();v[u.range.startRowIndex/SLOT_ROWS]=u.rows;save(v);writes++;
  if(lose){lose=false;throw Error('synthetic response lost after atomic file replacement');}
  return json({spreadsheetId,replies:[{}]});
 };
 return {fetchImpl,count:()=>writes,lose:()=>{lose=true;},wrong:()=>{wrong=true;},load,save};
}
export const delivery=m=>createGoogleSheetDelivery({mode:'isolated-candidate',spreadsheetId,sheetId,getAccessToken:async()=>token,fetchImpl:m.fetchImpl});
