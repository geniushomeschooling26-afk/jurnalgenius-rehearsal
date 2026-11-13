import test from 'node:test';import assert from 'node:assert/strict';
import {payloadDigest,sheetWorkerDigest,expectedReceipt,decodeProjection} from '../server/api/_lib/sheetProjectionM143.js';
import {runSheetDeliveryOnce} from '../server/api/_lib/sheetWorkerM143.js';
import {createSyntheticSheetReceiver} from './m143n-sheet-receiver-synthetic.mjs';
const id='10000000-0000-4000-8000-000000000143',student='20000000-0000-4000-8000-000000000143',other='20000000-0000-4000-8000-000000001433',subject='30000000-0000-4000-8000-000000001433',job0='60000000-0000-4000-8000-000000000143',job1='60000000-0000-4000-8000-000000001436',lease='70000000-0000-4000-8000-000000000143',token=Buffer.alloc(32,71).toString('base64url');
const member=(studentId)=>({studentId,code:'M143-S',name:'Synthetic',category:'SMA',level:'SMA',attendance:'Hadir',attendanceNote:'',score:90,academicNote:'=not a formula',attitudeNote:'Good'});
function envelope(revision=0,students=[member(student),member(other)]){
 const p={schema:'jg-sheet-projection-v1',journalId:id,revision,sessionKey:'test',date:'2028-06-01',material:'Synthetic lesson',teacher:{id,name:'Teacher'},subject:{id:subject,name:'IPS'},students},payload=JSON.stringify(p);
 return {jobId:revision===0?job0:job1,journalId:id,revision,digest:payloadDigest(payload),payload};
}
const response=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const claim=e=>({success:true,job:{id:e.jobId,journalId:e.journalId,revision:e.revision,digest:e.digest,payload:e.payload,lease,leaseUntil:'2028-06-01T00:00:00Z',attempt:1}});
function harness(e,deliver,finishOverride){
 const calls=[];return {calls,run:()=>runSheetDeliveryOnce({workerToken:token,journalId:id,deliver,rpc:async(name,args)=>{calls.push({name,args});if(args.p_action==='claim')return claim(e);return finishOverride??{success:true,jobId:e.jobId,journalId:id,revision:e.revision,state:args.p_action==='ack'?'delivered':'retry'};}})};
}
test('E3B2 receiver duplicate delivery, conflicting revision and stale revision are fenced; replacement removes member',async()=>{
 const r=createSyntheticSheetReceiver(),a=envelope(),b=envelope(1,[member(student)]);
 assert.deepEqual(await r.apply(a).json(),expectedReceipt(a));assert.deepEqual(await r.apply(a).json(),expectedReceipt(a));assert.equal(r.count(),1);
 const conflict={...a,jobId:job1};assert.equal(r.apply(conflict).status,409);
 assert.deepEqual(await r.apply(b).json(),expectedReceipt(b));assert.equal(r.apply(a).status,409);assert.equal(r.inspect(id).projection.students.length,1);assert.equal(r.inspect(id).projection.students[0].academicNote,'=not a formula');
 assert.equal(r.apply({...b,payload:b.payload+' '}).status,422);assert.equal(r.inspect(id).revision,1);
});
test('E3B2 worker only acknowledges exact matching JSON receipt, never leaks lease or credential to receiver',async()=>{
 const e=envelope(),r=createSyntheticSheetReceiver(),h=harness(e,async v=>{assert.deepEqual(v,e);assert.equal(Object.hasOwn(v,'lease'),false);return r.apply(v);});
 assert.equal((await h.run()).state,'delivered');assert.equal(h.calls.length,2);assert.equal(h.calls[0].args.p_digest,sheetWorkerDigest(token));assert.equal(h.calls[1].args.p_receipt,e.jobId);assert.equal(h.calls[1].args.p_lease,lease);
 for(const deliver of [async()=>new Response('<html>OK</html>',{status:200}),async()=>response({success:true}),async()=>response({...expectedReceipt(e),digest:'a'.repeat(64)}),async()=>response({...expectedReceipt(e),receipt:job1}),async()=>response(expectedReceipt(e),503),async()=>new Response('x'.repeat(5000),{headers:{'Content-Type':'application/json'}})]){
  const x=harness(e,deliver);assert.equal((await x.run()).state,'retry');assert.equal(x.calls[1].args.p_action,'fail');assert.equal(x.calls[1].args.p_receipt,null);
 }
});
test('E3B2 timeout after receiver commit retries same immutable envelope without duplicate projection; unknown DB acknowledgement not retried',async()=>{
 const e=envelope(),r=createSyntheticSheetReceiver();const a=harness(e,async v=>{r.apply(v);throw Error('simulated lost response');});assert.equal((await a.run()).state,'retry');assert.equal(a.calls[1].args.p_error,'TRANSPORT_UNKNOWN');assert.equal(r.count(),1);
 const b=harness(e,v=>r.apply(v));assert.equal((await b.run()).state,'delivered');assert.equal(r.count(),1);
 const c=harness(e,v=>r.apply(v),{success:false,code:'SHEET_SUPERSEDED'});assert.deepEqual(await c.run(),{state:'denied',code:'SHEET_SUPERSEDED'});assert.equal(c.calls.length,2);
 const d=harness(e,v=>r.apply(v),{success:true,state:'delivered'});assert.deepEqual(await d.run(),{state:'finish_unknown'});assert.equal(d.calls.length,2);
});
test('E3B2 invalid projection and malformed claim never send, invalid worker token rejected',async()=>{
 const e=envelope();assert.throws(()=>decodeProjection({...e,revision:1}),/SHEET_PROJECTION_INVALID/);
 const h=harness({...e,digest:'a'.repeat(64)},()=>{throw Error('must not send');});assert.deepEqual(await h.run(),{state:'claim_unknown'});assert.equal(h.calls.length,1);
 assert.throws(()=>sheetWorkerDigest('not-a-token'));assert.throws(()=>sheetWorkerDigest('A'.repeat(42)+'B'));
});
