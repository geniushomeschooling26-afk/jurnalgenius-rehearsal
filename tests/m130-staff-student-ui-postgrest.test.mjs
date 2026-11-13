// M-130 internal-only browser adapter -> handler -> real PostgREST.
// Never uses school Supabase, external IdP, legacy admin auth or hosted DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffStudentM130Bootstrap}
  from '../server/api/_lib/staffStudentBootstrapM130.js';
import {executePreviewStaffStudentM129List}
  from '../server/api/_lib/staffStudentListM129.js';
import {executePreviewStaffStudentM128Read}
  from '../server/api/_lib/staffStudentReadM128.js';
import {executePreviewStaffStudentM127Mutation}
  from '../server/api/_lib/staffStudentMutationM127.js';
import {
  listPreviewStaffStudents,readPreviewStaffStudent,
  updatePreviewStaffStudent,changePreviewStaffStudentStatus,
} from '../src/features/admin/students/staffStudentPreviewApi.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken}
  from '../server/api/_lib/staffIndividualSession.js';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'
  ||secret.length<32||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY
  ||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M130_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const ID='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ORIGIN='https://staff.jurnal.example',SECRET='Q'.repeat(48);
const env={
  JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',
  JG_STAFF_STUDENT_LIST_MODE:'preview',
  JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const uiEnv={VITE_JG_STAFF_STUDENT_UI_MODE:'preview'};
const cookie=n=>STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url');
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;
      return this;}};
}
async function api(path,{method='GET',data,anonymous=false}={}){
  const out=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(22000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await out.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:out.status,body};
}
async function gate(id){
  const x=await api('m059_student_write_gates?student_id=eq.'+id+
    '&select=revision');
  assert.equal(x.status,200,JSON.stringify(x));
  assert.equal(x.body.length,1);
  return x.body[0].revision;
}
async function auditCount(){
  const r=await api('m126_student_mutation_audits?select=request_id');
  assert.equal(r.status,200,JSON.stringify(r));return r.body.length;
}
async function rest(path,opts){
  const r=await api(path,{method:opts.method,data:JSON.parse(opts.body)});
  return {status:r.status,ok:r.status===200,json:async()=>r.body};
}
function browser({n=46,originOnGet=false,serverEnv={}}={}){
  const calls={browser:[],postgrest:0};
  async function proxyRest(path,opts){
    calls.postgrest++;
    return rest(path,opts);
  }
  async function fetchImpl(path,opts={}){
    calls.browser.push({path,method:opts.method,headers:opts.headers});
    assert.equal(opts.credentials,'same-origin');
    assert.equal(opts.cache,'no-store');
    const url=new URL(path,ORIGIN);
    const method=opts.method||'GET';
    const headers={host:'staff.jurnal.example',
      'sec-fetch-site':'same-origin',
      'x-jg-student-mode':opts.headers?.['X-JG-Student-Mode'],
      cookie:cookie(n),
      ...(opts.headers?.['X-JG-Staff-CSRF']
        ?{'x-jg-staff-csrf':opts.headers['X-JG-Staff-CSRF']}:{})};
    if(method!=='GET'||originOnGet)headers.origin=ORIGIN;
    if(opts.headers?.['Content-Type'])
      headers['content-type']=opts.headers['Content-Type'];
    const query=path==='/api/admin/staff-student-bootstrap'
      ?{}:path.startsWith('/api/admin/students?')
        ?Object.fromEntries(url.searchParams.entries())
        :{id:url.pathname.split('/')[4]};
    const req={method,url:path,query,headers,
      ...(opts.body!==undefined?{body:JSON.parse(opts.body)}:{})};
    const res=response();
    const active={...env,...serverEnv};
    let handler;
    if(path==='/api/admin/staff-student-bootstrap')
      handler=executePreviewStaffStudentM130Bootstrap;
    else if(path.startsWith('/api/admin/students?'))
      handler=executePreviewStaffStudentM129List;
    else if(path.endsWith('/status'))
      handler=executePreviewStaffStudentM127Mutation;
    else if(method==='GET')
      handler=executePreviewStaffStudentM128Read;
    else if(method==='PATCH')
      handler=executePreviewStaffStudentM127Mutation;
    else throw Error('M130_UNEXPECTED_BROWSER_ROUTE: '+path);
    await handler(req,res,{env:active,rest:proxyRest,limiter:async()=>true});
    return {status:res.statusCode,
      ok:res.statusCode>=200&&res.statusCode<300,
      json:async()=>res.body};
  }
  return {fetchImpl,calls};
}
for(let i=0;i<75;i++){
  const x=await api('rpc/m134_student_bootstrap_for_staff',{
    method:'POST',data:{p_session_digest:'0'.repeat(64)}});
  if(x.status===200)break;
  if(i===74)throw Error('M130_M134_SCHEMA_CACHE_NOT_READY '+JSON.stringify(x));
  await new Promise(r=>setTimeout(r,100));
}

test('M-130 real browser-shaped GET without forbidden Origin bootstraps, lists and reads scoped CAS',async()=>{
  const h=browser(),opts={env:uiEnv,fetchImpl:h.fetchImpl};
  const count=await auditCount();
  const list=await listPreviewStaffStudents({limit:20,...opts});
  assert.ok(list.students.length>=2,JSON.stringify(list));
  assert.equal(list.students.some(s=>s.id===ID),true);
  assert.equal(list.students.some(s=>s.id===B),true);
  assert.equal(list.students.length<=20,true);
  assert.equal(list.hasMore,false);
  const row=await readPreviewStaffStudent(ID,opts);
  assert.equal(row.student.id,ID);
  assert.equal(row.expectedRevision,await gate(ID));
  assert.equal(await auditCount(),count);
  assert.deepEqual(h.calls.browser.map(x=>x.path),[
    '/api/admin/staff-student-bootstrap',
    '/api/admin/students?limit=20',
    '/api/admin/staff-student-bootstrap',
    '/api/admin/students/'+ID,
  ]);
  assert.equal(h.calls.postgrest,4); // one atomic RPC per bootstrap/read
  for(const call of h.calls.browser.filter(x=>x.method==='GET')){
    assert.equal(call.headers.Origin,undefined);
    assert.equal(call.headers['X-JG-Student-Mode'],'preview');
  }
});
test('M-130 real UI API flow uses fresh CAS for UPDATE and STATUS; never retries stale write',async()=>{
  const h=browser(),opts={env:uiEnv,fetchImpl:h.fetchImpl};
  const before=await readPreviewStaffStudent(ID,opts),count=await auditCount();
  const value={name:'M130 Student Updated',code:'M130-A-UPDATE',
    level:'SD',category:'Independent',displayAll:true};
  const updated=await updatePreviewStaffStudent(ID,value,before.expectedRevision,opts);
  assert.equal(updated.code,value.code);
  assert.equal(updated.name,value.name);
  const post=await readPreviewStaffStudent(ID,opts);
  assert.equal(post.expectedRevision,before.expectedRevision+1);
  assert.equal(post.student.code,value.code);
  await assert.rejects(()=>updatePreviewStaffStudent(ID,value,
    before.expectedRevision,opts),e=>e.status===409);
  const changed=await changePreviewStaffStudentStatus(
    ID,!post.student.isActive,post.expectedRevision,opts);
  assert.equal(changed.isActive,!post.student.isActive);
  const final=await readPreviewStaffStudent(ID,opts);
  assert.equal(final.expectedRevision,post.expectedRevision+1);
  assert.equal(final.student.isActive,!post.student.isActive);
  assert.equal(await gate(ID),before.expectedRevision+2);
  assert.equal(await auditCount(),count+2);
  assert.equal(h.calls.browser.filter(x=>x.method==='PATCH').length,3);
  assert.equal(h.calls.browser.filter(x=>x.path==='/api/admin/staff-student-bootstrap').length,6);
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200);assert.equal(archives.body.length,13);
});
test('M-130 disabled bootstrap, stale staff, cross-site and unauthorized raw scopes fail closed',async()=>{
  const off=browser({serverEnv:{JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:undefined}});
  await assert.rejects(()=>listPreviewStaffStudents({
    env:uiEnv,fetchImpl:off.fetchImpl,
  }),e=>e.status===503);
  assert.equal(off.calls.browser.length,1);
  assert.equal(off.calls.postgrest,0);
  const stale=browser({n:42});
  await assert.rejects(()=>listPreviewStaffStudents({
    env:uiEnv,fetchImpl:stale.fetchImpl,
  }),e=>e.status===401);
  assert.equal(stale.calls.browser.length,1);
  const badRequest={method:'GET',url:'/api/admin/staff-student-bootstrap',
    query:{},headers:{host:'staff.jurnal.example',
      origin:'https://evil.example','sec-fetch-site':'cross-site',
      'x-jg-student-mode':'preview',cookie:cookie(46)}};
  const res=response();
  let direct=0;
  await executePreviewStaffStudentM130Bootstrap(badRequest,res,{
    env,rest:async()=>{direct++;throw Error('must not call DB')},
    limiter:async()=>true,
  });
  assert.equal(res.statusCode,403);
  assert.equal(direct,0);
  const noScope=await api('m049_staff_student_scopes?select=staff_id');
  assert.ok([401,403,404].includes(noScope.status),JSON.stringify(noScope));
  const missing=browser({n:45});
  await assert.rejects(()=>readPreviewStaffStudent(ID,{
    env:uiEnv,fetchImpl:missing.fetchImpl,
  }),e=>e.status===401);
  assert.equal(missing.calls.browser.length,1);
});
