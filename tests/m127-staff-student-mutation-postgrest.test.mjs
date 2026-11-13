// M-127 actual guarded Preview UPDATE/STATUS adapter over M-126 SQL.
// Runs only with M-077 internal Docker; never school Supabase.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffStudentM127Mutation}
  from '../server/api/_lib/staffStudentMutationM127.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken}
  from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL
  ||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M127_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const ORIGIN='https://staff.jurnal.example',SECRET='R'.repeat(48);
const env={
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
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
async function audits(){
  const r=await api('m126_student_mutation_audits?select=request_id,actor_id,student_id,action,before_state,after_state,gate_revision');
  assert.equal(r.status,200,JSON.stringify(r));
  return r.body;
}
function request(id,action,body,n=46){
  const req={method:'PATCH',query:{id},
    url:'/api/admin/students/'+id+(action==='status'?'/status':''),
    headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      'content-type':'application/json',
      cookie:STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url')},
    body};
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
function harness({envOverride={},limiter=async()=>true}={}){
  const paths=[];
  const rest=async(path,opts)=>{
    paths.push(path);
    const out=await api(path,{method:opts.method,data:JSON.parse(opts.body)});
    return {status:out.status,ok:out.status===200,json:async()=>out.body};
  };
  async function run(req){
    const out=response();
    await executePreviewStaffStudentM127Mutation(req,out,{
      env:{...env,...envOverride},rest,limiter,
    });
    return out;
  }
  return {run,paths};
}

test('M-127 actual HTTP adapter UPDATE commits source, CAS gate and immutable actor audit',async()=>{
  const before=await student(A),rev=await gate(A),prevAudits=(await audits()).length;
  const h=harness();
  const out=await h.run(request(A,'update',{
    code:'M127-A-NEW',name:'M127 Student Updated',level:'SD',
    category:'Independent',displayAll:false,expectedRevision:rev,
  }));
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.equal(out.body.source,'supabase');
  assert.equal(out.body.student.id,A);
  assert.equal(out.body.student.code,'M127-A-NEW');
  assert.equal(out.body.student.name,'M127 Student Updated');
  assert.equal(out.body.student.category,'Independent');
  assert.equal(out.body.student.displayAll,false);
  assert.deepEqual(h.paths,['rpc/m126_guarded_student_mutate']);
  assert.equal((await student(A)).code,'M127-A-NEW');
  assert.equal(await gate(A),rev+1);
  const newAudits=(await audits()).slice(prevAudits);
  assert.equal(newAudits.length,1);
  assert.equal(newAudits[0].actor_id,ACTOR);
  assert.equal(newAudits[0].student_id,A);
  assert.equal(newAudits[0].action,'update');
  assert.equal(newAudits[0].gate_revision,rev+1);
  assert.equal(newAudits[0].before_state.code,before.code);
  assert.equal(newAudits[0].after_state.code,'M127-A-NEW');
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|gateRevision|masterEpoch|sessionDigest/);
});
test('M-127 real STATUS uses staff scope and CAS without exposing audit metadata',async()=>{
  const before=await student(B),rev=await gate(B);
  const h=harness(),out=await h.run(request(B,'status',{
    isActive:!before.is_active,expectedRevision:rev,
  },47));
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.student.isActive,!before.is_active);
  assert.equal(out.body.student.code,before.code);
  assert.equal((await student(B)).is_active,!before.is_active);
  assert.equal(await gate(B),rev+1);
  assert.deepEqual(h.paths,['rpc/m126_guarded_student_mutate']);
  const found=(await audits()).filter(a=>a.student_id===B&&a.action==='status'
    &&a.gate_revision===rev+1);
  assert.equal(found.length,1);
  assert.equal(found[0].actor_id,ACTOR);
});
test('M-127 stale CAS, no-op, wrong scope and duplicate identity deny atomically',async()=>{
  const before=await student(A),revision=await gate(A);
  const count=(await audits()).length;
  const payload={code:'M127-A-OTHER',name:'M127 Student Updated',
    level:'SD',category:'Independent',displayAll:true,
    expectedRevision:revision-1};
  const stale=await harness().run(request(A,'update',payload));
  assert.equal(stale.statusCode,409,JSON.stringify(stale.body));
  assert.equal(stale.body.error.code,'STUDENT_REVISION_CONFLICT');
  const noOp=await harness().run(request(A,'status',{
    isActive:before.is_active,expectedRevision:revision,
  }));
  assert.equal(noOp.statusCode,409);
  const denied=await harness().run(request(A,'status',{
    isActive:!before.is_active,expectedRevision:revision,
  },45));
  assert.equal(denied.statusCode,403,JSON.stringify(denied.body));
  const duplicate=await harness().run(request(A,'update',{
    code:'M010-S2',name:'M127 Duplicate',level:'SD',
    category:'SD',displayAll:true,expectedRevision:revision,
  }));
  assert.equal(duplicate.statusCode,409,JSON.stringify(duplicate.body));
  assert.equal(duplicate.body.error.code,'STUDENT_DUPLICATE');
  assert.deepEqual(await student(A),before);
  assert.equal(await gate(A),revision);
  assert.equal((await audits()).length,count);
});
test('M-127 rejects bad Preview config, origin, CSRF and payload before RPC',async()=>{
  const state=await student(B),revision=await gate(B),count=(await audits()).length;
  for(const {envOverride={},mutate} of [
    {envOverride:{JG_STAFF_STUDENT_MUTATION_MODE:undefined}},
    {envOverride:{JG_STAFF_STUDENT_MUTATION_MODE:'typo'}},
    {envOverride:{VERCEL_ENV:'production'}},
    {envOverride:{SUPABASE_URL:'https://school.example'}},
    {mutate:r=>{r.headers.origin='https://evil.example';}},
    {mutate:r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);}},
    {mutate:r=>{r.body.actorId=ACTOR;}},
    {mutate:r=>{r.body.expectedRevision='0';}},
  ]){
    const h=harness({envOverride}),req=request(B,'status',{
      isActive:!state.is_active,expectedRevision:revision,
    });
    mutate?.(req);
    const out=await h.run(req);
    assert.ok([403,422,503].includes(out.statusCode),JSON.stringify(out.body));
    assert.deepEqual(h.paths,[]);
  }
  assert.deepEqual(await student(B),state);
  assert.equal(await gate(B),revision);
  assert.equal((await audits()).length,count);
  const archive=await api('student_report_draft_archives?select=id');
  assert.equal(archive.status,200);
  assert.equal(archive.body.length,13);
});
