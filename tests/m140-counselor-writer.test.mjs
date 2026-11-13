import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executeCounselorWriterM140,counselorWriteDigest,counselorWriteCsrf,COUNSELOR_WRITE_COOKIE} from '../server/api/_lib/counselorWriterM140.js';
import {writeCounselorReport} from '../server/api/_lib/counselorReports.js';
import {reviewAdminCounselorReport} from '../server/api/_lib/adminCounselorReports.js';
import {createCounselorSessionToken} from '../server/api/_lib/counselorSession.js';
import {createAdminSessionToken} from '../server/api/_lib/adminSession.js';
import {createAcademicToken} from '../server/api/_lib/academicAuth.js';
import router from '../api/index.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const student='20000000-0000-4000-8000-000000000071',report='50000000-0000-4000-8000-000000000071';
const origin='https://m140-app.example',token=Buffer.alloc(32,140).toString('base64url');
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'A'.repeat(40),JG_COUNSELOR_WRITE_MODE:'preview',JG_COUNSELOR_WRITE_ORIGIN:origin,JG_COUNSELOR_WRITE_CSRF_SECRET:'M140-synthetic-only-secret-'.repeat(2)};
const targets=[
 {action:'create',method:'POST',url:'/api/counselor/reports',query:{},body:{studentId:student,month:'2026-12',behaviorDescription:'Awal',followUpPlan:'Rencana'}},
 {action:'edit',method:'PATCH',url:'/api/counselor/reports/'+report,query:{id:report},body:{expectedVersion:1,behaviorDescription:'Perubahan',followUpPlan:'Rencana'}},
 {action:'submit',method:'POST',url:'/api/counselor/reports/'+report+'/submit',query:{id:report},body:{expectedVersion:2}},
];
function request(t){
 const req={method:t.method,url:t.url,query:{...t.query},body:{...t.body},headers:{host:'m140-app.example',origin,'sec-fetch-site':'same-origin','sec-fetch-mode':'cors','content-type':'application/json','x-jg-counselor-mode':'preview',cookie:COUNSELOR_WRITE_COOKIE+'='+token}};
 req.headers['x-jg-counselor-csrf']=counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET);return req;
}
function response(){const h=new Map();return {statusCode:200,body:null,headersSent:false,writableEnded:false,setHeader(k,v){h.set(k.toLowerCase(),v);},getHeader(k){return h.get(k.toLowerCase());},status(n){this.statusCode=n;return this;},json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;}};}
const json=b=>({status:200,ok:true,json:async()=>b});
async function run(t,{config=env,change,reply={success:false,code:'COUNSELOR_SCOPE_DENIED'},limit=true}={}){
 const req=request(t),res=response(),calls=[];change?.(req);
 await executeCounselorWriterM140(req,res,{env:config,limiter:async(_q,_r,o)=>{calls.push(['limit',o]);return limit;},rest:async(path,opts)=>{calls.push([path,JSON.parse(opts.body)]);return json(reply);}});
 return {res,calls,req};
}
test('M-140 default-off and mismatched configuration deny before any transport',async()=>{
 for(const config of [{}, {...env,JG_COUNSELOR_WRITE_MODE:'maintenance'}, {...env,VERCEL_ENV:'production'}, {...env,SUPABASE_URL:'https://other.example'}, {...env,JG_COUNSELOR_WRITE_CSRF_SECRET:''}])
  for(const t of targets){const {res,calls}=await run(t,{config});assert.equal(res.statusCode,503);assert.equal(res.body.error.code,'COUNSELOR_WRITES_BLOCKED');assert.deepEqual(calls,[]);}
});
test('M-140 strict canonical route, origin, cookie, csrf and JSON reject forged actor/student scope fields',async()=>{
 for(const t of targets){
  for(const [change,status] of [
   [r=>{r.url+='?x=1';},403],[r=>{r.headers.origin='https://evil.example';},403],
   [r=>{delete r.headers.origin;},403],[r=>{r.headers['sec-fetch-site']='cross-site';},403],
   [r=>{r.headers.cookie='jg_counselor_session=legacy';},401],
   [r=>{r.headers.cookie+='; '+r.headers.cookie;},401],
   [r=>{r.headers['x-jg-counselor-csrf']='X'.repeat(43);},403],
   [r=>{r.body.teacherId=student;},422],[r=>{r.headers['content-type']='text/plain';},415],
  ]){const {res,calls}=await run(t,{change});assert.equal(res.statusCode,status,JSON.stringify(res.body));assert.deepEqual(calls,[]);}
 }
 assert.notEqual(counselorWriteDigest(request(targets[0])),token);
});
test('M-140 scoped RPC receives only digest, action, canonical payload and request ID; limiter strictly fails closed',async()=>{
 for(const t of targets){
  const {res,calls,req}=await run(t);
  assert.equal(res.statusCode,403);assert.equal(calls.length,2);assert.equal(calls[0][1].failClosed,true);
  const [path,p]=calls[1];assert.equal(path,'rpc/m140_guarded_counselor_write');
  assert.deepEqual(Object.keys(p).sort(),['p_action','p_payload','p_request_id','p_session_digest']);
  assert.equal(p.p_session_digest,counselorWriteDigest(req));assert.equal(p.p_action,t.action);
  assert.ok(!JSON.stringify(p).includes(token));assert.match(p.p_request_id,/^m140-/);
  if(t.action==='create')assert.equal(p.p_payload.month,'2026-12-01');else assert.equal(p.p_payload.reportId,report);
  const stopped=await run(t,{limit:false});assert.equal(stopped.res.statusCode,503);assert.equal(stopped.calls.length,1);
 }
});
test('M-140 scoped replies validate version, status, data and errors without exposing raw DB failure',async()=>{
 for(const t of targets){
  const data={id:report,studentId:student,month:'2026-12',status:t.action==='submit'?'submitted':'draft',version:t.action==='create'?1:t.body.expectedVersion+1,behaviorDescription:t.body.behaviorDescription??'Perubahan',followUpPlan:'Rencana',revisionNote:'',updatedAt:'2026-11-12T00:00:00Z'};
  const result=await run(t,{reply:{success:true,gateRevision:2,data}});
  assert.equal(result.res.statusCode,t.action==='create'?201:200);assert.deepEqual(result.res.body.report,data);
  const malformed=await run(t,{reply:{success:true,gateRevision:2,data:{...data,version:99}}});assert.equal(malformed.res.statusCode,503);
  const stale=await run(t,{reply:{success:false,code:'VERSION_CONFLICT'}});assert.equal(stale.res.statusCode,409);
 }
});
test('M-140 consolidated route default denies all legacy counselor writes and permanently retires admin review',async()=>{
 const previous={...process.env},fetch=globalThis.fetch;let calls=0;
 try{
  Object.assign(process.env,{COUNSELOR_TEACHER_CODE:'M140',COUNSELOR_SESSION_SECRET:'counselor-synthetic-only-'.repeat(2),ADMIN_SESSION_SECRET:'admin-synthetic-only-'.repeat(2),ACADEMIC_ADMIN_SESSION_SECRET:'academic-synthetic-only-'.repeat(2)});
  delete process.env.JG_COUNSELOR_WRITE_MODE;globalThis.fetch=async()=>{calls++;throw Error('unexpected transport');};
  for(const t of targets){
   const req=request(t);req.query={route:t.url.slice(5)};req.headers.cookie='jg_counselor_session='+createCounselorSessionToken(student);
   const res=response();await router(req,res);assert.equal(res.statusCode,503,JSON.stringify(res.body));assert.equal(res.body.error.code,'COUNSELOR_WRITES_BLOCKED');
  }
  const admin=createAdminSessionToken(),url='/api/admin/counselor-reports/'+report+'/review',req={method:'POST',url,query:{route:url.slice(5)},body:{action:'verify',expectedVersion:1},headers:{cookie:'jg_admin_session='+admin+'; jg_academic_session='+createAcademicToken(Date.now(),admin)}};
  const res=response();await router(req,res);assert.equal(res.statusCode,410,JSON.stringify(res.body));assert.equal(res.body.error.code,'COUNSELOR_REVIEW_RETIRED');
  await assert.rejects(()=>writeCounselorReport(),e=>e.status===503);
  await assert.rejects(()=>reviewAdminCounselorReport(),e=>e.status===410);
  assert.equal(calls,0);
 }finally{process.env=previous;globalThis.fetch=fetch;}
});
test('M-140 restricted SQL, atomic audit, separate controls and default closed gate; parent policy and release boundaries remain',()=>{
 const sql=read('./fixtures/m140-counselor-scoped-writer.sql'),runner=read('../scripts/m077-local-postgrest-smoke.ps1');
 assert.match(sql,/values\(true,false\)/);assert.match(sql,/nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit/);
 assert.match(sql,/report_month=v_month and enabled for share/);assert.match(sql,/m059_student_write_gates where student_id=v_student for update/);
 assert.match(sql,/m140_counselor_epoch=v_auth_epoch/);assert.match(sql,/new\.code is distinct from old\.code/);
 assert.match(sql,/with check\(false\)/);assert.match(sql,/insert into public\.counselor_report_events/);assert.match(sql,/insert into public\.m140_counselor_write_audits/);
 assert.doesNotMatch(sql,/pg_sleep|m140_test_|p_hold_ms|lock table/i);
 assert.ok(runner.indexOf('M-138 PASS:')<runner.indexOf('M-140 PASS:'));
 assert.match(read('./m140-counselor-writer-postgrest.test.mjs'),/M140_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
 const plan=JSON.parse(read('./fixtures/m137-migration-privilege-review.json'));
 assert.equal(plan.inventory.find(x=>x.path.endsWith('m140-counselor-test-controls.sql')).classification,'historical_or_test_only');
 assert.match(read('../server/api/_lib/studentMonthlyPreview.js'),/status=in\.\(submitted,verified\)/);
 assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
 assert.equal(JSON.parse(read('./fixtures/m090-archive-security-release-gates.json')).productionReady,false);
});
