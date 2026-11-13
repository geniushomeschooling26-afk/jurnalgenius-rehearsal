import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {SHEET_BUDGET,runBudgetedSheetDeliveryOnce,createSheetScheduler} from '../server/api/_lib/sheetSchedulerM143.js';
import {createGoogleSheetDelivery} from '../server/api/_lib/sheetSlotM143.js';
import {payloadDigest,expectedReceipt} from '../server/api/_lib/sheetProjectionM143.js';
const journalId='10000000-0000-4000-8000-000000000143',jobId='60000000-0000-4000-8000-000000000143',studentId='20000000-0000-4000-8000-000000000143',subjectId='30000000-0000-4000-8000-000000000143',lease='70000000-0000-4000-8000-000000000143',workerToken=Buffer.alloc(32,71).toString('base64url'),spreadsheetId='synthetic-only-sheet-000000000001',sheetId=123456,token='synthetic-oauth-token-0000000000001';
const payload=JSON.stringify({schema:'jg-sheet-projection-v1',journalId,revision:0,sessionKey:'test',date:'2028-06-01',material:'Synthetic',teacher:{id:journalId,name:'Teacher'},subject:{id:subjectId,name:'IPS'},students:[{studentId,code:'001',name:'Synthetic',category:'SMA',level:'SMA',attendance:'Hadir',attendanceNote:'',score:90,academicNote:'',attitudeNote:''}]});
const envelope={jobId,journalId,revision:0,payload,digest:payloadDigest(payload)},destination={success:true,jobId,journalId,revision:0,digest:envelope.digest,spreadsheetId,sheetId,slot:0},receipt=()=>new Response(JSON.stringify(expectedReceipt(envelope)),{status:200,headers:{'Content-Type':'application/json'}});
function harness({ttl=60000,reserveDelay=0,deliverDelay=0,deliverError=false,finishUnknown=false,wallRollback=0}={}){
 const calls=[],signals=[];let elapsed=0,wall=Date.parse('2028-06-01T00:00:00Z'),sends=0;
 const advance=ms=>{elapsed+=ms;wall+=ms;};
 const rpc=async(name,args,{signal})=>{
  assert.ok(signal);signal.throwIfAborted();signals.push(signal);calls.push(name==='m143_sheet_reserve'?'reserve':args.p_action);
  if(args.p_action==='claim')return {success:true,job:{id:jobId,journalId,revision:0,digest:envelope.digest,payload,lease,leaseUntil:new Date(wall+ttl).toISOString(),attempt:1}};
  if(name==='m143_sheet_reserve'){advance(reserveDelay);wall-=wallRollback;return destination;}
  if(finishUnknown)throw Error('unknown commit');
  return {success:true,jobId,journalId,revision:0,state:args.p_action==='ack'?'delivered':'retry'};
 };
 const deliver=async(e,d,{signal})=>{assert.deepEqual(e,envelope);assert.deepEqual(d,destination);signals.push(signal);signal.throwIfAborted();sends++;advance(deliverDelay);if(deliverError)throw Error('unknown remote write');return receipt();};
 return {calls,signals,sends:()=>sends,run:()=>runBudgetedSheetDeliveryOnce({workerToken,rpc,deliver,now:()=>wall,monotonic:()=>elapsed})};
}
test('E3C4C fixed budget fits 60s lease, exact delivery and no extra RPC',async()=>{
 const b=SHEET_BUDGET;assert.equal(b.claimMs+b.reserveMs+b.deliveryMs+b.finishMs+b.marginMs,b.tickMs);assert.ok(b.tickMs<b.leaseMs);
 const h=harness();assert.equal((await h.run()).state,'delivered');assert.deepEqual(h.calls,['claim','reserve','ack']);assert.equal(h.sends(),1);assert.ok(h.signals.every(s=>s.aborted));
});
test('E3C4C shortened/expired lease and elapsed reservation prevent remote send',async()=>{
 for(const ttl of [0,1000,39999]){const h=harness({ttl});assert.deepEqual(await h.run(),{state:'budget_deferred'});assert.deepEqual(h.calls,['claim']);assert.equal(h.sends(),0);}
 const h=harness({reserveDelay:11000});assert.deepEqual(await h.run(),{state:'retry',jobId,journalId,revision:0});assert.deepEqual(h.calls,['claim','reserve','fail']);assert.equal(h.sends(),0);
 const short=harness({ttl:45000,reserveDelay:6000,wallRollback:30000});assert.deepEqual(await short.run(),{state:'retry',jobId,journalId,revision:0});assert.equal(short.sends(),0);assert.deepEqual(short.calls,['claim','reserve','fail']);
});
test('E3C4C unknown transport retries only through DB; exhausted finish budget never sends ACK',async()=>{
 const lost=harness({deliverError:true});assert.deepEqual(await lost.run(),{state:'retry',jobId,journalId,revision:0});assert.deepEqual(lost.calls,['claim','reserve','fail']);
 const finish=harness({finishUnknown:true});assert.equal((await finish.run()).state,'finish_unknown');assert.deepEqual(finish.calls,['claim','reserve','ack']);
 const expired=harness({deliverDelay:49000});assert.deepEqual(await expired.run(),{state:'budget_deferred'});assert.deepEqual(expired.calls,['claim','reserve']);assert.equal(expired.sends(),1);
});
test('E3C4C scheduler default disabled, one job per tick, no overlapping local claim and no secret output',async()=>{
 let calls=0,release;const gate=new Promise(r=>{release=r;});
 const disabled=createSheetScheduler({mode:'production',rpc:()=>{calls++;}});assert.deepEqual(await disabled(),{state:'disabled'});assert.equal(calls,0);
 const tick=createSheetScheduler({mode:'isolated-candidate',workerToken,spreadsheetId,sheetId,getAccessToken:async()=>token,fetchImpl:()=>{throw Error('no network');},rpc:async(name,args,{signal})=>{calls++;assert.equal(args.p_journal,null);signal.throwIfAborted();await gate;return {success:true,job:null};}});
 const first=tick();assert.deepEqual(await tick(),{state:'busy'});release();assert.deepEqual(await first,{state:'idle'});assert.deepEqual(await tick(),{state:'idle'});assert.equal(calls,2);
});
test('E3C4C Sheets transport checks cancellation after token and before any next network request',async()=>{
 let release,calls=0;const gate=new Promise(r=>{release=r;});const c=new AbortController();
 const deliver=createGoogleSheetDelivery({mode:'isolated-candidate',spreadsheetId,sheetId,getAccessToken:async({signal})=>{assert.ok(signal);await gate;return token;},fetchImpl:()=>{calls++;throw Error('must not fetch');}});
 const pending=deliver(envelope,destination,{signal:c.signal});c.abort();release();await assert.rejects(pending);assert.equal(calls,0);
 const q=new AbortController();const d=createGoogleSheetDelivery({mode:'isolated-candidate',spreadsheetId,sheetId,getAccessToken:async()=>token,fetchImpl:async(_url,{signal})=>{calls++;assert.ok(signal);q.abort();return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}});}});
 await assert.rejects(d(envelope,destination,{signal:q.signal}));assert.equal(calls,1);
 const source=readFileSync(new URL('../server/api/_lib/sheetSlotM143.js',import.meta.url),'utf8');assert.match(source,/AbortSignal\.timeout\(8000\)/);assert.match(source,/AbortSignal\.timeout\(2000\)/);
});

test('E3C4C scheduler tick strips job identifiers on persisted retry, not only idle',async()=>{
 const calls=[];let sends=0;
 const tick=createSheetScheduler({mode:'isolated-candidate',workerToken,spreadsheetId,sheetId,getAccessToken:async()=>token,fetchImpl:async(_url,opt)=>{sends++;opt.signal.throwIfAborted();throw Error('synthetic transport failure');},rpc:async(name,args,{signal})=>{
  signal.throwIfAborted();calls.push(name==='m143_sheet_reserve'?'reserve':args.p_action);
  if(args.p_action==='claim')return {success:true,job:{id:jobId,journalId,revision:0,digest:envelope.digest,payload,lease,leaseUntil:new Date(Date.now()+60000).toISOString(),attempt:1}};
  if(name==='m143_sheet_reserve')return destination;
  assert.equal(args.p_action,'fail');assert.equal(args.p_job,jobId);assert.equal(args.p_revision,0);assert.equal(args.p_error,'TRANSPORT_UNKNOWN');
  return {success:true,jobId,journalId,revision:0,state:'retry'};
 }});
 assert.deepEqual(await tick(),{state:'retry'});assert.deepEqual(calls,['claim','reserve','fail']);assert.equal(sends,1);
});
