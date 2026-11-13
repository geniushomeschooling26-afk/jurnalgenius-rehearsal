// M-134 offline identity bootstrap source and fail-closed contracts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executePreviewStaffStudentM130Bootstrap} from '../server/api/_lib/staffStudentBootstrapM130.js';
import {makeStaffSessionCsrfToken,staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ACTOR='47000000-0000-4000-8000-000000000134',ORIGIN='https://staff.jurnal.example';
const SECRET='S'.repeat(48);
const env={
  JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',
  JG_STAFF_STUDENT_LIST_MODE:'preview',JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'Z'.repeat(40),
};
const req=()=>({method:'GET',url:'/api/admin/staff-student-bootstrap',query:{},
  headers:{host:'staff.jurnal.example','sec-fetch-site':'same-origin',
    'x-jg-student-mode':'preview',cookie:'__Host-jg_staff_session='+Buffer.alloc(32,134).toString('base64url')}});
function response(){
  const h=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){h.set(k.toLowerCase(),v);},getHeader(k){return h.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},json(v){this.body=v;this.headersSent=true;return this;}};
}
async function invoke({proof={actorId:ACTOR,role:'academic_admin'},config={},request=req(),status=200,throwDb=false}={}){
  const r=response(),calls=[];
  await executePreviewStaffStudentM130Bootstrap(request,r,{env:{...env,...config},
    limiter:async(_q,_s,opts)=>{assert.equal(opts.failClosed,true);return true;},
    rest:async(path,opts)=>{calls.push({path,body:JSON.parse(opts.body)});
      if(throwDb)throw Error('synthetic unavailable');
      return {status,ok:status===200,json:async()=>proof};
    }});
  return {r,calls};
}
test('M-134 student-only bootstrap requires no master mode, secret or global grant and emits only role plus CSRF',async()=>{
  const request=req(),{r,calls}=await invoke({request});
  assert.equal(r.statusCode,200);
  assert.deepEqual(r.body,{success:true,role:'academic_admin',csrfToken:makeStaffSessionCsrfToken(request,{secret:SECRET})});
  assert.deepEqual(calls,[{path:'rpc/m134_student_bootstrap_for_staff',body:{p_session_digest:staffSessionDigestFromRequest(request)}}]);
  assert.doesNotMatch(JSON.stringify(r.body),/actorId|masterEpoch|authEpoch|sessionDigest|studentId/);
  assert.equal(r.getHeader('Cache-Control'),'no-store, private');
});
test('M-134 rejects old master proof, wrong role, malformed identity and unavailable DB without fallback',async()=>{
  for(const opts of [
    {proof:null},{proof:{}},{proof:[]},{proof:{actorId:ACTOR,role:'academic_auditor'}},
    {proof:{actorId:'47000000-0000-4000-000000000134',role:'academic_admin'}},
    {proof:{actorId:ACTOR,role:'academic_admin',masterEpoch:1}},
    {proof:{actorId:ACTOR,role:'academic_admin',authEpoch:1}},
    {status:404},{status:503},{throwDb:true},
  ]){
    const {r,calls}=await invoke(opts);
    assert.equal(r.statusCode,opts.proof===null?401:503,JSON.stringify(opts));
    assert.equal(calls.length,1);
    assert.equal(calls[0].path,'rpc/m134_student_bootstrap_for_staff');
    assert.notEqual(r.body.success,true);
  }
});
test('M-134 unchanged default-off, Production, malformed request and duplicate session cookie deny before RPC',async()=>{
  for(const config of [{JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:undefined},{VERCEL_ENV:'production'},
    {JG_STAFF_STUDENT_READ_MODE:undefined},{JG_STAFF_OIDC_MODE:'off'}]){
    const {r,calls}=await invoke({config});assert.equal(r.statusCode,503);assert.equal(calls.length,0);
  }
  const forged=req();forged.query.actorId=ACTOR;
  const a=await invoke({request:forged});assert.equal(a.r.statusCode,403);assert.equal(a.calls.length,0);
  const duplicate=req();duplicate.headers.cookie+='; '+duplicate.headers.cookie;
  const b=await invoke({request:duplicate});assert.equal(b.r.statusCode,401);assert.equal(b.calls.length,0);
});
test('M-134 SQL candidate is identity-only restricted private owner, no master or student data access, no test controls',()=>{
  const sql=read('./fixtures/m134-student-atomic-bootstrap.sql');
  const body=sql.split('as $m134$')[1].split('$m134$;')[0];
  assert.match(sql,/set local role m124_student_owner/);
  assert.match(sql,/security definer[\s\S]*set search_path=pg_catalog,pg_temp/);
  assert.match(sql,/public\.m134_student_bootstrap_for_staff\(p_session_digest text\)[\s\S]*security invoker/);
  assert.match(body,/t\.revoked_at is null and t\.expires_at>clock_timestamp\(\)/);
  assert.match(body,/s\.active=true and s\.role='academic_admin'/);
  assert.match(body,/t\.issued_role=s\.role and t\.auth_epoch=s\.m047_auth_epoch/);
  assert.match(body,/for share of t,s;/);
  assert.doesNotMatch(body,/master_global_grants|m082_master_epoch|m049_staff_student_scopes|m124_student_create_grants|public\.students|pg_sleep|p_hold_ms/i);
  assert.doesNotMatch(sql,/m134_test_|grant (?:select|insert|update|delete) on/i);
  const master=read('./fixtures/m121-atomic-master-bootstrap.sql');
  assert.ok(master.includes('for share of t,s,g_teacher,g_subject'));
});
test('M-134 actual SQL tests ordered before destructive M-122, audit and release gates stay closed',()=>{
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.ok(runner.indexOf('M-129 PASS:')<runner.indexOf('M-134 install restricted identity-only bootstrap'));
  assert.ok(runner.indexOf('M-134 install restricted identity-only bootstrap')<runner.indexOf('  # M-130:'));
  assert.ok(runner.indexOf('M-130 PASS:')<runner.indexOf('M-134 PASS:'));
  assert.ok(runner.indexOf('M-134 PASS:')<runner.indexOf('  # M-111 already restored'));
  assert.ok(runner.includes('m134-student-bootstrap-postgrest.test.mjs'));
  const plan=JSON.parse(read('./fixtures/m132-staging-readiness-review.json'));
  assert.equal(plan.blockers.find(b=>b.id==='STUDENT_BOOTSTRAP_SCOPE').state,'source_remediated_hosted_pending');
  assert.equal(plan.stagingReady,false);assert.equal(plan.productionReady,false);
  assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
  assert.equal(JSON.parse(read('./fixtures/m090-archive-security-release-gates.json')).productionReady,false);
});
