import test from 'node:test';import assert from 'node:assert/strict';
import {executeCleanReports,verifyCleanArchiveEnvelope,blockLegacyCleanReports} from '../server/api/_lib/cleanReportsM143.js';
import {resolveApiRoute} from '../server/api/router.js';
import {buildDraftPdf} from '../server/api/_lib/reportDraftPdf.js';import {buildDraftXlsx} from '../server/api/_lib/reportDraftXlsx.js';
import {student,other,legacyId,env,snapshot,request,response,envelope,profileData,digest,actor} from './m143e-clean-http-harness.mjs';
const target={student,month:'2026-01',archive:legacyId};
const body={action:'detail',studentId:student,month:'2026-01',archiveId:legacyId};
async function run(b,reply,opts={}){const req=opts.req||request(b),res=response(),calls=[];await executeCleanReports(req,res,{env:opts.env||env,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);return true;},rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});return {status:opts.status||200,ok:!opts.status,json:async()=>reply};}});return {res,calls};}
test('M-143D1 exact router, default OFF, no legacy fallback, provenance and CSRF',async()=>{
 assert.ok(resolveApiRoute('admin/clean-reports'));assert.ok(resolveApiRoute('admin/clean-reports/bootstrap'));
 const off=await run(body,envelope(),{env:{}});assert.equal(off.res.statusCode,503);assert.equal(off.calls.length,0);
 for(const mutate of [q=>q.headers.origin='https://evil.test',q=>delete q.headers['x-jg-report-csrf'],q=>q.headers.cookie='__Host-jg_staff_session=bad',q=>q.query.extra='1',q=>q.url+='/extra',q=>q.body.actorId=actor]){
  const req=request({...body});mutate(req);const r=await run(body,envelope(),{req});assert.ok(r.res.statusCode>=400);assert.equal(r.calls.length,0);
 }
 const r=response();assert.equal(blockLegacyCleanReports({},r,{}),false);assert.equal(blockLegacyCleanReports({},r,{JG_STAFF_DB_CONTRACT:'clean-m143'}),true);assert.equal(r.statusCode,503);
});
test('M-143D1 old and new digest verification rejects mismatched raw, snapshot, scope and unknown scheme',()=>{
 for(const scheme of ['legacy-node-v1','pg-jsonb-v1']){
  const e=envelope(scheme);assert.deepEqual(verifyCleanArchiveEnvelope(e,target),e.archive);
  const changed=structuredClone(e);changed.archive.snapshot.student.name='Tampered';assert.equal(verifyCleanArchiveEnvelope(changed,target),null);
  const bad=structuredClone(e);bad.archive.hash='b'.repeat(64);assert.equal(verifyCleanArchiveEnvelope(bad,target),null);
  assert.equal(verifyCleanArchiveEnvelope(e,{...target,student:other}),null);
 }
 const pg=envelope('pg-jsonb-v1');pg.digestInput+=' ';assert.equal(verifyCleanArchiveEnvelope(pg,target),null);
 const legacy=envelope();legacy.archive.digestScheme='unknown';assert.equal(verifyCleanArchiveEnvelope(legacy,target),null);
});
test('M-143D1 actual export renderer parity for both schemes; invalid historical hash never yields bytes',async()=>{
 for(const scheme of ['legacy-node-v1','pg-jsonb-v1'])for(const format of ['pdf','xlsx']){
  const e=envelope(scheme),r=await run({...body,action:'export',format},e);
  assert.equal(r.res.statusCode,200);assert.equal(r.calls.length,1);assert.equal(r.calls[0].p.p_action,'export');assert.equal(r.calls[0].p.p_format,format);assert.ok(r.calls[0].p.p_request);
  assert.deepEqual(r.res.body,format==='pdf'?buildDraftPdf(snapshot):buildDraftXlsx(snapshot));
 }
 const e=envelope();e.archive.hash='a'.repeat(64);const r=await run({...body,action:'export',format:'pdf'},e);assert.equal(r.res.statusCode,409);assert.equal(Buffer.isBuffer(r.res.body),false);
});
test('M-143D1 scoped profile writes return transaction DTO; stale and outage no retry',async()=>{
 const b={action:'profile_save',studentId:student,data:profileData},record={...snapshot.profile,version:2};
 const r=await run(b,{success:true,record,gateRevision:3,version:2,studentId:student,kind:'profile',month:null});assert.equal(r.res.statusCode,200);assert.equal(r.calls[0].path,'rpc/m101_guarded_academic_write');assert.equal(r.calls[0].p.p_session_digest,digest);assert.equal(r.calls[0].p.p_expected_version,1);assert.deepEqual(r.res.body.profile,record);
 const stale=await run(b,{success:false,code:'VERSION_CONFLICT'});assert.equal(stale.res.statusCode,409);assert.equal(stale.calls.length,1);
 const outage=await run(b,{}, {status:503});assert.equal(outage.res.statusCode,503);assert.equal(outage.calls.length,1);
});
test('M-143D1 exact list cursor and preview/detail projections never expose digest input',async()=>{
 const d=await run(body,envelope('pg-jsonb-v1'));assert.equal(d.res.statusCode,200);assert.equal(Object.hasOwn(d.res.body,'digestInput'),false);
 const p=await run({action:'preview',studentId:student,month:'2026-01'},{success:true,preview:snapshot});assert.equal(p.res.statusCode,200);assert.equal(p.res.body.preview.counselor.status,'submitted');
 const {snapshot:ignored,...meta}=envelope().archive;
 const l=await run({action:'list',studentId:student,month:'2026-01',cursor:null},{success:true,archives:[meta],hasMore:false,nextCursor:null});assert.equal(l.res.statusCode,200);
 const dup=await run({action:'list',studentId:student,month:'2026-01',cursor:null},{success:true,archives:[meta,meta],hasMore:false,nextCursor:null});assert.equal(dup.res.statusCode,503);
});
