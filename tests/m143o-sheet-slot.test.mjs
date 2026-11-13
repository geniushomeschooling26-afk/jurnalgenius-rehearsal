import {model,delivery} from './m143o-sheet-model.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {payloadDigest,expectedReceipt} from '../server/api/_lib/sheetProjectionM143.js';
import {buildSheetSlot,decodeSheetSlot,latestSheetProjections,createGoogleSheetDelivery,SLOT_ROWS,SLOT_COLS,GRID_ROWS} from '../server/api/_lib/sheetSlotM143.js';
import {runSheetDeliveryOnce} from '../server/api/_lib/sheetWorkerM143.js';
const spreadsheetId='synthetic-only-sheet-000000000001',sheetId=123456,token='synthetic-oauth-token-0000000000001',journalId='10000000-0000-4000-8000-000000000143',studentId='20000000-0000-4000-8000-000000000143',subjectId='30000000-0000-4000-8000-000000001433',lease='70000000-0000-4000-8000-000000000143';
const e=(revision=0,notes='=SUM(A1:A2)')=>{const jobId='60000000-0000-4000-8000-'+String(143+revision).padStart(12,'0'),payload=JSON.stringify({schema:'jg-sheet-projection-v1',journalId,revision,sessionKey:'test',date:'2028-06-01',material:'=literal material',teacher:{id:journalId,name:'Teacher'},subject:{id:subjectId,name:'IPS'},students:[{studentId,code:'001',name:'Synthetic',category:'SMA',level:'SMA',attendance:'Hadir',attendanceNote:'',score:90,academicNote:notes,attitudeNote:'Good'}]});return {jobId,journalId,revision,digest:payloadDigest(payload),payload};};
const dest=(x,slot=x.revision)=>({success:true,jobId:x.jobId,journalId:x.journalId,revision:x.revision,digest:x.digest,spreadsheetId,sheetId,slot});
const json=v=>new Response(JSON.stringify(v),{status:200,headers:{'Content-Type':'application/json'}});
test('E3B3 typed fixed range, lossless raw payload chunks and fail-closed limits',()=>{
 const x=e(0,'a'.repeat(29600)+'😀'+'b'.repeat(500)),d=dest(x,499),b=buildSheetSlot(x,d);
 assert.equal(b.range.startRowIndex,499*SLOT_ROWS);assert.equal(b.range.endRowIndex,GRID_ROWS);assert.equal(b.rows[1].values[1].userEnteredValue.stringValue,'=literal material');assert.equal(b.rows[2].values[2].userEnteredValue.stringValue,'001');assert.equal(b.rows[2].values[8].userEnteredValue.numberValue,90);
 assert.deepEqual(decodeSheetSlot(b.rows,d),x);assert.ok(!JSON.stringify(b.body).includes('formulaValue'));assert.throws(()=>buildSheetSlot(x,dest(x,500)));assert.throws(()=>buildSheetSlot(e(0,'x'.repeat(40001)),dest(e(0,'x'.repeat(40001)))),/SHEET_CELL_LIMIT/);
});
test('E3B3 persistent API model: lost reply, restart, exact readback, delayed old revision cannot overwrite latest',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'jg-sheet-')),file=join(dir,'grid.json');writeFileSync(file,'{}');
 try{
  const newer=e(2),old=e(0),middle=e(1),m=model(file);m.lose();await assert.rejects(delivery(m)(newer,dest(newer)),/response lost/);assert.equal(m.count(),1);
  const restarted=model(file);assert.deepEqual(await (await delivery(restarted)(newer,dest(newer))).json(),expectedReceipt(newer));assert.equal(restarted.count(),0);
  await delivery(restarted)(old,dest(old));await delivery(restarted)(middle,dest(middle));assert.equal(restarted.count(),2);
  const grid=restarted.load();assert.equal(latestSheetProjections([0,1,2].map(i=>({rows:grid[i],destination:{spreadsheetId,sheetId,slot:i}})))[0].revision,2);
  await assert.rejects(delivery(restarted)(middle,dest(middle,2)),/SHEET_SLOT_CONFLICT/);assert.equal(restarted.count(),2);
  const tampered=structuredClone(grid);tampered[2][2].values[9]={userEnteredValue:{formulaValue:'=1'}};restarted.save(tampered);await assert.rejects(delivery(restarted)(newer,dest(newer)),/SHEET_READBACK_INVALID/);assert.equal(restarted.count(),2);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('E3B3 binding mismatch, wrong grid, disabled mode and unknown reservation perform no write',async()=>{
 const x=e(),dir=mkdtempSync(join(tmpdir(),'jg-sheet-')),file=join(dir,'grid.json');writeFileSync(file,'{}');const m=model(file);
 try{
  assert.throws(()=>createGoogleSheetDelivery({mode:'production',spreadsheetId,sheetId,getAccessToken:()=>token,fetchImpl:m.fetchImpl}),/BLOCKED/);
  await assert.rejects(delivery(m)(x,{...dest(x),sheetId:1}),/BINDING/);m.wrong();await assert.rejects(delivery(m)(x,dest(x)),/BINDING/);assert.equal(m.count(),0);
  const calls=[],workerToken=Buffer.alloc(32,71).toString('base64url');let sent=0;
  const rpc=async(name,args)=>{calls.push({name,args});if(name==='m143_sheet_reserve')return {success:false,code:'SHEET_DESTINATION_FULL'};return {success:true,job:{id:x.jobId,journalId,revision:0,digest:x.digest,payload:x.payload,lease,leaseUntil:'2028-06-01T00:00:00Z',attempt:1}};};
  assert.deepEqual(await runSheetDeliveryOnce({workerToken,journalId,rpc,reserveDestination:true,deliver:()=>{sent++;}}),{state:'destination_blocked',code:'SHEET_DESTINATION_FULL'});assert.equal(sent,0);assert.equal(calls.length,2);assert.equal(calls[1].args.p_lease,lease);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('E3B3 ledger rejects duplicate older revision even when latest was scanned first',()=>{
 const old=e(0),newer=e(2);
 const slot=(x,i)=>({rows:buildSheetSlot(x,dest(x,i)).rows,destination:{spreadsheetId,sheetId,slot:i}});
 assert.throws(()=>latestSheetProjections([slot(newer,2),slot(old,0),slot(old,3)]),/SHEET_DUPLICATE_REVISION/);
});
