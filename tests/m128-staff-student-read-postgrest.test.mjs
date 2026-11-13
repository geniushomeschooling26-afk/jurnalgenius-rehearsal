// M-128 actual staff GET+CAS read via restricted PostgREST, disposable only.
// This is NOT authorized hosted/school Supabase test code.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffStudentM128Read}
  from '../server/api/_lib/staffStudentReadM128.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY
  ||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M128_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ORIGIN='https://staff.jurnal.example';
const SECRET='Q'.repeat(48);
const ACTOR='47000000-0000-4000-8000-000000000001';
const env={
  JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const cookie=n=>STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url');
const digest=n=>staffSessionDigestFromRequest({headers:{cookie:cookie(n)}});
async function api(path,{method='GET',data,anonymous=false}={}){
  const out=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await out.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:out.status,body};
}
const rpc=(name,data={},options={})=>api('rpc/'+name,{method:'POST',data,...options});
async function student(id){
  const r=await api('students?id=eq.'+id+
    '&select=id,code,name,level,category,display_all,is_active');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1,JSON.stringify(r));
  return r.body[0];
}
async function gate(id){
  const r=await api('m059_student_write_gates?student_id=eq.'+id+
    '&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1);
  return r.body[0].revision;
}
async function auditCount(){
  const r=await api('m126_student_mutation_audits?select=request_id');
  assert.equal(r.status,200);
  return r.body.length;
}
function request(id=A,n=46){
  const req={url:'/api/admin/students/'+id,method:'GET',
    query:{id},headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      cookie:cookie(n)}};
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:SECRET});
  return req;
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;
      return this;}};
}
function harness({overrides={}}={}){
  const paths=[];
  const rest=async(path,opts)=>{
    paths.push(path);
    const r=await api(path,{method:opts.method,data:JSON.parse(opts.body)});
    return {status:r.status,ok:r.status===200,json:async()=>r.body};
  };
  async function run(req=request()){
    const out=response();
    await executePreviewStaffStudentM128Read(req,out,{
      env:{...env,...overrides},rest,limiter:async()=>true,
    });
    return out;
  }
  return {paths,run};
}
const scoped=(id=A,n=46,hold=0)=>rpc('m128_scoped_student_read',{
  p_session_digest:digest(n),p_student_id:id,p_hold_ms:hold,
});
const status=(id,rev,value,reqId,n=46)=>rpc('m126_guarded_student_mutate',{
  p_session_digest:digest(n),p_student_id:id,p_action:'status',
  p_code:null,p_name:null,p_level:null,p_category:null,
  p_display_all:null,p_is_active:value,p_expected_revision:rev,
  p_request_id:reqId,p_hold_ms:0,
});
const update=(id,rev,hold=0)=>rpc('m126_guarded_student_mutate',{
  p_session_digest:digest(46),p_student_id:id,p_action:'update',
  p_code:'M128-A-CAS',p_name:'M128 Postwrite Student',
  p_level:'SD',p_category:'Independent',p_display_all:true,
  p_is_active:null,p_expected_revision:rev,
  p_request_id:'m128-writer-held-update',p_hold_ms:hold,
});
for(let i=0;i<75;i++){
  const probe=await scoped(A,42);
  if(probe.status===200&&probe.body?.code==='STAFF_SCOPE_DENIED')break;
  if(i===74)throw Error('M128_SCHEMA_CACHE_NOT_READY '+JSON.stringify(probe));
  await sleep(100);
}

test('M-128 restricted reader denies anon, stale staff, wrong scope and invalid input',async()=>{
  const anon=await rpc('m128_scoped_student_read',{
    p_session_digest:digest(46),p_student_id:A,p_hold_ms:0,
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),JSON.stringify(anon));
  for(const [id,n,expected] of [
    [A,42,'STAFF_SCOPE_DENIED'],
    [A,45,'STAFF_SCOPE_DENIED'],
    ['20000000-0000-4000-8000-000000000125',46,'STAFF_SCOPE_DENIED'],
  ]){
    const result=await scoped(id,n);
    assert.equal(result.status,200,JSON.stringify(result));
    assert.deepEqual(result.body,{success:false,code:expected});
  }
  const invalid=await rpc('m128_scoped_student_read',{
    p_session_digest:'bad-digest',p_student_id:A,p_hold_ms:0,
  });
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_INPUT'});
});
test('M-128 actual GET returns source row and same-transaction CAS revision, no audit',async()=>{
  const before=await student(A),revision=await gate(A),audits=await auditCount();
  const h=harness(),out=await h.run(request(A));
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.equal(out.body.student.id,A);
  assert.equal(out.body.student.code,before.code);
  assert.equal(out.body.student.name,before.name);
  assert.equal(out.body.student.category,before.category);
  assert.equal(out.body.student.isActive,before.is_active);
  assert.equal(out.body.expectedRevision,revision);
  assert.deepEqual(h.paths,['rpc/m128_scoped_student_read']);
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  assert.equal(await auditCount(),audits);
  assert.equal(await gate(A),revision);
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|gateRevision|masterEpoch|sessionDigest/);
});
test('M-128 HTTP GET rejects hostile origin, CSRF, body and misconfigured mode before RPC',async()=>{
  const before=await student(B),revision=await gate(B),audits=await auditCount();
  for(const {overrides={},mutate} of [
    {overrides:{JG_STAFF_STUDENT_READ_MODE:undefined}},
    {overrides:{JG_STAFF_STUDENT_READ_MODE:'typo'}},
    {overrides:{VERCEL_ENV:'production'}},
    {overrides:{SUPABASE_URL:'https://prod.example'}},
    {mutate:r=>{r.headers.origin='https://evil.example';}},
    {mutate:r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);}},
    {mutate:r=>{r.headers.cookie='';}},
    {mutate:r=>{r.body={actorId:ACTOR};}},
    {mutate:r=>{r.query.select='*';}},
  ]){
    const h=harness({overrides}),req=request(B);
    mutate?.(req);
    const out=await h.run(req);
    assert.ok([401,403,422,503].includes(out.statusCode),JSON.stringify(out.body));
    assert.deepEqual(h.paths,[]);
  }
  assert.deepEqual(await student(B),before);
  assert.equal(await gate(B),revision);
  assert.equal(await auditCount(),audits);
});
test('M-128 observed SHARE gate lock blocks same-student status writer without global blocking',async()=>{
  const revA=await gate(A),revB=await gate(B);
  const aBefore=await student(A),bBefore=await student(B);
  let readDone=false,writeDone=false,otherDone=false;
  const held=scoped(A,46,1300).then(v=>{readDone=true;return v;});
  let observed=false;
  for(let i=0;i<75;i++){
    const r=await rpc('m128_gate_read_lock_active');
    if(r.status===200&&r.body===true){observed=true;break;}
    if(readDone)break;
    await sleep(20);
  }
  assert.equal(observed,true,'M128_GATE_SHARE_LOCK_NOT_OBSERVED');
  const write=status(A,revA,!aBefore.is_active,'m128-after-read-status')
    .then(v=>{writeDone=true;return v;});
  const other=status(B,revB,!bBefore.is_active,'m128-independent-b-status',47)
    .then(v=>{otherDone=true;return v;});
  await sleep(160);
  assert.equal(readDone,false,'M128_READ_HOLD_EXPIRED_TOO_EARLY');
  assert.equal(writeDone,false,'M128_SAME_STUDENT_WRITER_IGNORED_SHARE_GATE');
  const independent=await other;
  assert.equal(independent.status,200,JSON.stringify(independent));
  assert.equal(independent.body?.success,true,JSON.stringify(independent));
  const readResult=await held,writeResult=await write;
  assert.equal(readResult.status,200,JSON.stringify(readResult));
  assert.equal(readResult.body?.success,true,JSON.stringify(readResult));
  assert.equal(readResult.body.gateRevision,revA);
  assert.equal(readResult.body.studentRecord.isActive,aBefore.is_active);
  assert.equal(writeResult.status,200,JSON.stringify(writeResult));
  assert.equal(writeResult.body?.success,true,JSON.stringify(writeResult));
  assert.equal(writeResult.body.gateRevision,revA+1);
  assert.equal(await gate(A),revA+1);
  assert.equal(await gate(B),revB+1);
  assert.equal(otherDone,true);
  assert.equal((await student(A)).is_active,!aBefore.is_active);
});
test('M-128 reader waits on held M-126 UPDATE and returns postwrite CAS',async()=>{
  const revision=await gate(A),audits=await auditCount();
  let writerDone=false,readerDone=false;
  const writer=update(A,revision,1300).then(v=>{writerDone=true;return v;});
  let lock=false;
  for(let i=0;i<75;i++){
    const r=await rpc('m124_preinsert_lock_active');
    if(r.status===200&&r.body===true){lock=true;break;}
    if(writerDone)break;
    await sleep(20);
  }
  assert.equal(lock,true,'M128_WRITER_IDENTITY_LOCK_NOT_OBSERVED');
  const h=harness();
  const reader=h.run(request(A)).then(v=>{readerDone=true;return v;});
  await sleep(160);
  assert.equal(writerDone,false,'M128_WRITER_RELEASED_TOO_EARLY');
  assert.equal(readerDone,false,'M128_READ_BYPASSED_WRITER_GATE');
  const finished=await writer;
  assert.equal(finished.status,200,JSON.stringify(finished));
  assert.equal(finished.body?.success,true,JSON.stringify(finished));
  assert.equal(finished.body.gateRevision,revision+1);
  const out=await reader;
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.student.code,'M128-A-CAS');
  assert.equal(out.body.student.name,'M128 Postwrite Student');
  assert.equal(out.body.expectedRevision,revision+1);
  assert.deepEqual(h.paths,['rpc/m128_scoped_student_read']);
  assert.equal(await gate(A),revision+1);
  assert.equal(await auditCount(),audits+1);
  const archive=await api('student_report_draft_archives?select=id');
  assert.equal(archive.status,200);
  assert.equal(archive.body.length,13);
});
