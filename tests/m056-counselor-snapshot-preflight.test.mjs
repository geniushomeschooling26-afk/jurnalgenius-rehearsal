import test from 'node:test';
import assert from 'node:assert/strict';
import {assertCounselorSourceMatchesPreview}
  from '../server/api/_lib/counselorArchivePreflight.js';
const ID='20000000-0000-4000-8000-000000000071';
const REPORT='50000000-0000-4000-8000-000000000071';
const preview=(counselor=null)=>({
  reportType:'internal_preview',issuable:false,finalized:false,
  student:{id:ID},month:'2026-08',counselor,
});
const note={id:REPORT,status:'submitted',version:2,
  behaviorDescription:'PRIVATE_NOTE',followUpPlan:'PRIVATE_FOLLOWUP'};
const row=(status='submitted',version=2)=>({
  id:REPORT,student_id:ID,report_month:'2026-08-01',status,version,
});
async function check(p,dbRows){
  let calls=0;
  const rest=async(path,options)=>{
    calls++;
    const q=new URL('https://example.test/'+path).searchParams;
    assert.equal(q.get('student_id'),'eq.'+ID);
    assert.equal(q.get('report_month'),'eq.2026-08-01');
    assert.equal(q.get('select'),'id,student_id,report_month,status,version');
    assert.equal(options.method,'GET');
    return {ok:true,status:200,json:async()=>dbRows};
  };
  const result=await assertCounselorSourceMatchesPreview(p,{rest});
  assert.equal(calls,1);
  return result;
}
test('M-056 source reread accepts only the exact already submitted counselor revision',async()=>{
  assert.equal(await check(preview(note),[row()]),true);
  assert.equal(await check(preview(),[row('draft',3)]),true);
  assert.equal(await check(preview(),[row('revision_requested',4)]),true);
  assert.equal(await check(preview(),[]),true);
});
test('M-056 detects submit, withdraw or new revision occurring during preview construction',async()=>{
  for(const [p,db] of [
    [preview(note),[row('draft',3)]],
    [preview(note),[row('submitted',5)]],
    [preview(note),[row('revision_requested',3)]],
    [preview(),[row('submitted',2)]],
    [preview(),[row('verified',4)]],
    [preview(note),[]],
  ])await assert.rejects(check(p,db),
    err=>err.code==='COUNSELOR_SOURCE_CHANGED'&&err.status===409);
});
test('M-056 fails closed for stale/malformed/cross-student sources or DB outage',async()=>{
  for(const rows of [
    [row(),row()],
    [{...row(),student_id:'20000000-0000-4000-8000-000000000072'}],
    [{...row(),report_month:'2026-09-01'}],
    [{...row(),version:'2'}],
    [{...row(),status:'invalid'}],
    {rows:[row()]},
  ])await assert.rejects(check(preview(note),rows),
    err=>err.code==='COUNSELOR_SOURCE_UNAVAILABLE'&&err.status===503);
  await assert.rejects(assertCounselorSourceMatchesPreview(preview(note),{
    rest:async()=>{throw Error('POSTGREST_DOWN');},
  }),err=>err.code==='COUNSELOR_SOURCE_UNAVAILABLE');
  await assert.rejects(assertCounselorSourceMatchesPreview(preview(note),{
    rest:async()=>({ok:false,status:503}),
  }),err=>err.code==='COUNSELOR_SOURCE_UNAVAILABLE');
  await assert.rejects(assertCounselorSourceMatchesPreview(preview({
    status:'draft',id:REPORT,version:1,
  }),{rest:async()=>({ok:true,status:200,json:async()=>[]})}));
});
