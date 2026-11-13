// M-140 disposable-only real PostgreSQL/PostgREST and actual API adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executeCounselorWriterM140,counselorWriteDigest,counselorWriteCsrf,COUNSELOR_WRITE_COOKIE} from '../server/api/_lib/counselorWriterM140.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {buildSubmittedCounselorQuery} from '../server/api/_lib/studentMonthlyPreview.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)throw Error('M140_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(role){const now=Math.floor(Date.now()/1000),s=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:now,exp:now+1800});return s+'.'+crypto.createHmac('sha256',secret).update(s).digest('base64url');}
const service=jwt('service_role'),browser=jwt('authenticated'),teacher='10000000-0000-4000-8000-000000000072',other='20000000-0000-4000-8000-000000000071';
const origin='https://m140-app.example',cookie=COUNSELOR_WRITE_COOKIE+'='+Buffer.alloc(32,140).toString('base64url'),digest=counselorWriteDigest({headers:{cookie}});
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'T'.repeat(40),JG_COUNSELOR_WRITE_MODE:'preview',JG_COUNSELOR_WRITE_ORIGIN:origin,JG_COUNSELOR_WRITE_CSRF_SECRET:'M140-synthetic-only-'.repeat(2)};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function rest(path,opts={},auth=service){return fetch(base+'/'+path,{method:opts.method||'GET',signal:AbortSignal.timeout(20000),redirect:'error',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...opts.headers},...(opts.body===undefined?{}:{body:opts.body})});}
async function api(path,opts={},auth=service){const r=await rest(path,opts,auth);let body=null;try{body=await r.json();}catch{}return {status:r.status,body};}
const rpc=(name,data={},auth=service)=>api('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},auth);
async function rows(path){const r=await api(path);assert.equal(r.status,200,JSON.stringify(r));return r.body;}
async function control(p_kind,p_enabled){const r=await rpc('m140_test_control',{p_kind,p_enabled});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body,true);}
for(let i=0;i<100;i++){const r=await rpc('m140_test_gate_held');if(r.status===200)break;if(i===99)throw Error('M140_SCHEMA_NOT_READY');await pause(100);}
const candidates=await rows('students?code=eq.M136-OPEN&select=id,is_active');assert.equal(candidates.length,1);assert.equal(candidates[0].is_active,true);const A=candidates[0].id,month='2026-12';
const beforeHistorical=await rows('counselor_reports?select=*&order=id');
const beforeArchives=await rows('student_report_draft_archives?select=id,snapshot_hash&order=id');
const create={studentId:A,month:month+'-01',behaviorDescription:'',followUpPlan:''};
const p=(action,payload,id,session=digest)=>({p_session_digest:session,p_action:action,p_payload:payload,p_request_id:id});
const write=(action,payload,id,session=digest)=>rpc('m140_guarded_counselor_write',p(action,payload,id,session));
const edit=(id,version,description='M140 Synthetic observation')=>({reportId:id,expectedVersion:version,behaviorDescription:description,followUpPlan:'M140 Synthetic follow up'});
let reportId;
function denied(r,code){assert.equal(r.status,200,JSON.stringify(r));assert.deepEqual(r.body,{success:false,code});}
async function state(){return {reports:await rows('counselor_reports?student_id=eq.'+A+'&select=*&order=id'),
 gate:await rows('m059_student_write_gates?student_id=eq.'+A+'&select=revision,updated_at'),
 events:await rows('counselor_report_events?select=id,report_id,actor_teacher_id,action,report_version&order=id'),
 audits:await rows('m140_counselor_write_audits?select=*&order=request_id')};}
function response(){const h=new Map();return {statusCode:200,body:null,headersSent:false,writableEnded:false,setHeader(k,v){h.set(k.toLowerCase(),v);},getHeader(k){return h.get(k.toLowerCase());},status(n){this.statusCode=n;return this;},json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;}};}
const limiter=(req,res,opts)=>enforceRateLimit(req,res,opts,{consumeRateLimitImpl:async(_q,scope,limit,window)=>{const r=await rpc('consume_api_rate_limit',{p_key:'m140-'+scope,p_limit:limit,p_window_seconds:window});assert.equal(r.status,200,JSON.stringify(r));return r.body;}});
async function invoke(method,url,query,body){const req={method,url,query,body,headers:{host:'m140-app.example',origin,'sec-fetch-site':'same-origin','sec-fetch-mode':'cors','content-type':'application/json','x-jg-counselor-mode':'preview',cookie}};
 req.headers['x-jg-counselor-csrf']=counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET);const res=response();await executeCounselorWriterM140(req,res,{env,rest,limiter});return res;}
test('M-140 default closed, legacy RPC and raw report/event DML denied; browser cannot invoke scoped writer',async()=>{
 const before=await state();denied(await write('create',create,'m140-closed'),'COUNSELOR_WRITES_BLOCKED');
 for(const [name,data] of [['counselor_write_report',{p_actor_teacher_id:teacher,p_action:'create',p_payload:create}],['admin_review_counselor_report',{p_report_id:'50000000-0000-4000-8000-000000000071',p_action:'verify',p_expected_version:1,p_revision_note:''}]])
  assert.ok([401,403,404].includes((await rpc(name,data)).status));
 for(const [path,method,data] of [['counselor_reports','POST',{student_id:A}],['counselor_reports?student_id=eq.'+A,'PATCH',{behavior_description:'forged'}],['counselor_reports?student_id=eq.'+A,'DELETE'],['counselor_report_events','POST',{report_id:'50000000-0000-4000-8000-000000000071'}],['m140_counselor_write_audits','POST',{request_id:'m140-forged'}]]){
  const r=await api(path,{method,headers:{'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});assert.ok([401,403].includes(r.status),JSON.stringify(r));
 }
 for(const auth of [null,browser])assert.ok([401,403,404].includes((await rpc('m140_guarded_counselor_write',p('create',create,'m140-browser'),auth)).status));
 const raw=await api('sessions?select=digest',{headers:{'Accept-Profile':'m140_counselor_private'}});assert.ok([401,403,404,406].includes(raw.status));
 assert.deepEqual(await state(),before);
});
test('M-140 exact student-month grant, opaque session, create/edit API, draft excluded and CAS validated',async()=>{
 await control('barrier',true);const start=await state();
 denied(await write('create',{...create,studentId:other},'m140-other'),'COUNSELOR_SCOPE_DENIED');
 denied(await write('create',{...create,month:'2027-01-01'},'m140-month'),'COUNSELOR_SCOPE_DENIED');
 denied(await write('create',create,'m140-invalid-session','0'.repeat(64)),'COUNSELOR_SCOPE_DENIED');
 denied(await write('create',{...create,teacherId:teacher},'m140-extra'),'INVALID_INPUT');
 assert.deepEqual(await state(),start);
 const made=await invoke('POST','/api/counselor/reports',{}, {...create,month});
 assert.equal(made.statusCode,201,JSON.stringify(made.body));reportId=made.body.report.id;assert.equal(made.body.report.version,1);assert.equal(made.body.report.status,'draft');
 assert.deepEqual(await rows(buildSubmittedCounselorQuery(A,month)),[]);
 denied(await write('create',create,'m140-duplicate'),'REPORT_ALREADY_EXISTS');
 denied(await write('submit',{reportId,expectedVersion:1},'m140-empty'),'REQUIRED_NOTES_MISSING');
 denied(await write('edit',edit('50000000-0000-4000-8000-000000000071',1),'m140-ungranted-report'),'COUNSELOR_SCOPE_DENIED');
 const changed=await invoke('PATCH','/api/counselor/reports/'+reportId,{id:reportId},{expectedVersion:1,behaviorDescription:'M140 Synthetic observation',followUpPlan:'M140 Synthetic follow up'});
 assert.equal(changed.statusCode,200,JSON.stringify(changed.body));assert.equal(changed.body.report.version,2);
 denied(await write('edit',edit(reportId,1),'m140-stale'),'VERSION_CONFLICT');
 const after=await state();assert.equal(after.gate[0].revision,start.gate[0].revision+2);assert.equal(after.events.length,start.events.length+2);assert.equal(after.audits.length,2);
 assert.deepEqual(await rows(buildSubmittedCounselorQuery(A,month)),[]);
});
test('M-140 duplicate audit rolls back source/gate/both audits and concurrent CAS admits one edit only',async()=>{
 const before=await state();const used=before.audits[0].request_id;
 const failed=await write('edit',edit(reportId,2,'M140 rollback'),used);
 assert.equal(failed.status,409,JSON.stringify(failed));assert.equal(failed.body.code,'23505');assert.deepEqual(await state(),before);
 const race=await Promise.all([write('edit',edit(reportId,2,'M140 Race A'),'m140-cas-a'),write('edit',edit(reportId,2,'M140 Race B'),'m140-cas-b')]);
 assert.equal(race.filter(x=>x.status===200&&x.body.success===true).length,1);
 assert.equal(race.filter(x=>x.body.code==='VERSION_CONFLICT').length,1);
 const after=await state();assert.equal(after.reports[0].version,3);assert.equal(after.gate[0].revision,before.gate[0].revision+1);assert.equal(after.events.length,before.events.length+1);assert.equal(after.audits.length,before.audits.length+1);
});
test('M-140 grant revocation waits for admitted transaction; subsequent scope write denied without mutation',async()=>{
 let heldDone=false,revokedDone=false;
 const held=rpc('m140_test_hold_write',p('edit',edit(reportId,3,'M140 before revocation'),'m140-race-grant')).then(x=>{heldDone=true;return x;});
 let found=false;for(let i=0;i<200;i++){const q=await rpc('m140_test_gate_held');assert.equal(q.status,200);if(q.body===true){found=true;break;}if(heldDone)break;await pause(20);}
 assert.ok(found&&!heldDone,'M140_GRANT_LOCK_NOT_OBSERVED');
 const revoke=control('grant',false).then(()=>{revokedDone=true;});
 await pause(150);assert.equal(revokedDone,false);
 const success=await held;assert.equal(success.status,200,JSON.stringify(success));assert.equal(success.body.success,true);await revoke;
 const before=await state();assert.equal(before.reports[0].version,4);
 denied(await write('edit',edit(reportId,4),'m140-after-revoke'),'COUNSELOR_SCOPE_DENIED');assert.deepEqual(await state(),before);
 await control('grant',true);
});
test('M-140 submitted automatically included, immutable historical reports and archives preserved; closed barrier/session deny',async()=>{
 const before=await state();
 const out=await invoke('POST','/api/counselor/reports/'+reportId+'/submit',{id:reportId},{expectedVersion:4});
 assert.equal(out.statusCode,200,JSON.stringify(out.body));assert.equal(out.body.report.status,'submitted');assert.equal(out.body.report.version,5);
 const visible=await rows(buildSubmittedCounselorQuery(A,month));assert.equal(visible.length,1);assert.equal(visible[0].id,reportId);assert.equal(visible[0].status,'submitted');
 denied(await write('edit',edit(reportId,5),'m140-locked'),'REPORT_LOCKED');
 const after=await state();assert.equal(after.gate[0].revision,before.gate[0].revision+1);assert.equal(after.events.length,before.events.length+1);assert.equal(after.audits.length,before.audits.length+1);
 assert.ok(after.audits.every(a=>a.actor_teacher_id===teacher&&a.student_id===A&&a.report_id===reportId));
 await control('barrier',false);denied(await write('submit',{reportId,expectedVersion:5},'m140-after-close'),'COUNSELOR_WRITES_BLOCKED');
 await control('barrier',true);await control('revoke',true);
 denied(await write('submit',{reportId,expectedVersion:5},'m140-after-logout'),'COUNSELOR_SCOPE_DENIED');
 await control('barrier',false);assert.deepEqual(await state(),after);
 const now=await rows('counselor_reports?select=*&order=id');assert.deepEqual(now.filter(x=>x.id!==reportId),beforeHistorical);
 assert.deepEqual(await rows('student_report_draft_archives?select=id,snapshot_hash&order=id'),beforeArchives);assert.equal(beforeArchives.length,13);
});
