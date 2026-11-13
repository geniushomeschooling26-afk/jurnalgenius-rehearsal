// M-134 real PostgreSQL/PostgREST, disposable M-077 network ONLY.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {executePreviewStaffStudentM130Bootstrap} from '../server/api/_lib/staffStudentBootstrapM130.js';
import {makeStaffSessionCsrfToken,staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32
  ||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M134_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
function token(role){
  const signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:now,exp:now+1800});
  return signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
}
const jwt=token('service_role');
const A='20000000-0000-4000-8000-000000000071',B='20000000-0000-4000-8000-000000000072';
const STAFF='47000000-0000-4000-8000-000000000134',NO_GRANT='47000000-0000-4000-8000-000000000135';
const ORIGIN='https://staff.jurnal.example',SECRET='S'.repeat(48);
const env={
  JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',
  JG_STAFF_STUDENT_LIST_MODE:'preview',JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'Z'.repeat(40),
};
function request(n){
  return {method:'GET',url:'/api/admin/staff-student-bootstrap',query:{},
    headers:{host:'staff.jurnal.example','sec-fetch-site':'same-origin',
      'x-jg-student-mode':'preview',cookie:'__Host-jg_staff_session='+Buffer.alloc(32,n).toString('base64url')}};
}
const digest=n=>staffSessionDigestFromRequest(request(n));
async function api(path,{method='GET',data,auth=jwt}={}){
  const r=await fetch(base+'/'+path,{method,redirect:'manual',signal:AbortSignal.timeout(22000),
    headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await r.text();let body=null;try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:r.status,body};
}
const rpc=(name,data={},opts={})=>api('rpc/'+name,{method:'POST',data,...opts});
async function atomic(n){
  const x=await rpc('m134_student_bootstrap_for_staff',{p_session_digest:digest(n)});
  assert.equal(x.status,200,JSON.stringify(x));return x.body;
}
async function bootstrap(n){
  const headers=new Map(),r={statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},getHeader(k){return headers.get(k.toLowerCase());},
    status(c){this.statusCode=c;return this;},json(v){this.body=v;this.headersSent=true;return this;}};
  const calls=[];
  await executePreviewStaffStudentM130Bootstrap(request(n),r,{env,limiter:async()=>true,
    rest:async(path,opts)=>{
      calls.push(path);const x=await api(path,{method:opts.method,data:JSON.parse(opts.body)});
      return {status:x.status,ok:x.status===200,json:async()=>x.body};
    }});
  assert.deepEqual(calls,['rpc/m134_student_bootstrap_for_staff']);return r;
}
const list=n=>rpc('m129_scoped_student_list',{p_session_digest:digest(n),p_cursor:null,p_page_size:20,p_hold_ms:0});
const detail=(n,id)=>rpc('m128_scoped_student_read',{p_session_digest:digest(n),p_student_id:id,p_hold_ms:0});
const status=(n,id,revision,value,requestId)=>rpc('m126_guarded_student_mutate',{
  p_session_digest:digest(n),p_student_id:id,p_action:'status',p_code:null,p_name:null,p_level:null,p_category:null,
  p_display_all:null,p_is_active:value,p_expected_revision:revision,p_request_id:requestId,p_hold_ms:0,
});
async function gate(id){
  const r=await api('m059_student_write_gates?student_id=eq.'+id+'&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body.length,1);return r.body[0].revision;
}
async function auditCount(){
  const r=await api('m126_student_mutation_audits?select=request_id');assert.equal(r.status,200);return r.body.length;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<100;i++){
  const r=await rpc('m134_student_bootstrap_for_staff',{p_session_digest:digest(134)});
  if(r.status===200&&r.body?.actorId===STAFF)break;
  if(i===99)throw Error('M134_SCHEMA_OR_SESSION_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}
async function observeLock(finished){
  const started=Date.now();let probes=0;
  while(Date.now()-started<15000){
    const r=await rpc('m134_test_identity_lock_active');probes++;
    assert.equal(r.status,200,JSON.stringify(r));
    if(r.body===true){assert.equal(finished(),false,'M134 holder already completed');return;}
    if(finished())throw Error('M134_HOLDER_FINISHED_BEFORE_LOCK probes='+probes);
    await sleep(25);
  }
  throw Error('M134_IDENTITY_LOCK_NOT_OBSERVED probes='+probes);
}
test('M-134 student-only admin denied master bootstrap, allowed identity + exact scoped list/detail/status CAS',async()=>{
  const master=await rpc('m121_master_bootstrap_for_staff',{p_session_digest:digest(134)});
  assert.equal(master.status,200);assert.equal(master.body,null);
  assert.deepEqual(await atomic(134),{actorId:STAFF,role:'academic_admin'});
  const h=await bootstrap(134);assert.equal(h.statusCode,200,JSON.stringify(h.body));
  assert.deepEqual(h.body,{success:true,role:'academic_admin',csrfToken:makeStaffSessionCsrfToken(request(134),{secret:SECRET})});
  const l=await list(134);assert.equal(l.status,200);assert.equal(l.body.success,true,JSON.stringify(l));
  assert.deepEqual(l.body.records.map(r=>r.id),[A]);assert.equal(l.body.hasMore,false);
  const a=await detail(134,A);assert.equal(a.status,200);assert.equal(a.body.success,true,JSON.stringify(a));
  assert.equal(a.body.studentRecord.id,A);assert.equal(a.body.studentRecord.category,'Independent');
  assert.equal(a.body.gateRevision,await gate(A));
  const denied=await detail(134,B);assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const beforeB=await gate(B),count=await auditCount();
  const bad=await status(134,B,beforeB,false,'m134-denied-B');
  assert.deepEqual(bad.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal(await gate(B),beforeB);assert.equal(await auditCount(),count);
  const changed=await status(134,A,a.body.gateRevision,!a.body.studentRecord.isActive,'m134-student-only-A');
  assert.equal(changed.status,200,JSON.stringify(changed));assert.equal(changed.body.success,true,JSON.stringify(changed));
  assert.equal(changed.body.actorId,STAFF);assert.equal(changed.body.gateRevision,a.body.gateRevision+1);
  assert.equal(await auditCount(),count+1);
});
test('M-134 active admin with no grants receives identity proof, but no student rows or writes',async()=>{
  assert.deepEqual(await atomic(135),{actorId:NO_GRANT,role:'academic_admin'});
  assert.equal((await bootstrap(135)).statusCode,200);
  const l=await list(135);assert.equal(l.body.success,true,JSON.stringify(l));assert.deepEqual(l.body.records,[]);
  assert.deepEqual((await detail(135,A)).body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const rev=await gate(A),count=await auditCount();
  assert.deepEqual((await status(135,A,rev,false,'m134-no-grants')).body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal(await gate(A),rev);assert.equal(await auditCount(),count);
});
test('M-134 rejects auditor, inactive, expired, revoked, unknown, invalid digest and browser DB roles',async()=>{
  for(const n of [136,137,138,140,142]){
    assert.equal(await atomic(n),null,'session '+n);
    assert.equal((await bootstrap(n)).statusCode,401,'session '+n);
  }
  for(const value of [null,'bad-digest','0'.repeat(64)]){
    const x=await rpc('m134_student_bootstrap_for_staff',{p_session_digest:value});
    assert.equal(x.status,200,JSON.stringify(x));assert.equal(x.body,null);
  }
  for(const auth of [null,token('authenticated')]){
    const x=await rpc('m134_student_bootstrap_for_staff',{p_session_digest:digest(134)},{auth});
    assert.ok([401,403,404].includes(x.status),JSON.stringify(x));
  }
  for(const path of ['m047_staff_sessions?select=session_digest','m049_staff_student_scopes?select=staff_id',
    'm124_student_create_grants?select=staff_id']){
    const x=await api(path);assert.ok([401,403,404].includes(x.status),JSON.stringify(x));
  }
});
test('M-134 category grant removal immediately excludes row and denies mutation while identity remains valid',async()=>{
  const rev=await gate(A),count=await auditCount();
  assert.equal((await rpc('m134_test_remove_category')).body,true);
  assert.equal((await bootstrap(134)).statusCode,200);
  const l=await list(134);assert.equal(l.body.success,true,JSON.stringify(l));assert.deepEqual(l.body.records,[]);
  assert.deepEqual((await detail(134,A)).body,{success:false,code:'STAFF_CATEGORY_DENIED'});
  assert.deepEqual((await status(134,A,rev,false,'m134-revoked-category')).body,{success:false,code:'STAFF_CATEGORY_DENIED'});
  assert.equal(await gate(A),rev);assert.equal(await auditCount(),count);
});
test('M-134 real session revoke waits for locked bootstrap, then old cookie and data RPC deny',async()=>{
  let heldDone=false,revokeDone=false;
  const held=rpc('m134_test_hold_identity',{p_case:'revoke'}).then(x=>{heldDone=true;return x;});
  await observeLock(()=>heldDone);
  const revoke=rpc('m134_test_revoke_session').then(x=>{revokeDone=true;return x;});
  await sleep(150);assert.equal(revokeDone,false,'M134_REVOKE_BYPASSED_LOCK');
  const result=await held;assert.equal(result.status,200,JSON.stringify(result));
  assert.deepEqual(result.body,{actorId:STAFF,role:'academic_admin'});
  const done=await revoke;assert.equal(done.status,200,JSON.stringify(done));assert.equal(done.body,true);
  assert.equal(await atomic(141),null);assert.equal((await bootstrap(141)).statusCode,401);
  assert.deepEqual((await list(141)).body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal((await atomic(134)).actorId,STAFF);
});
test('M-134 real staff role change waits for lock, restored role cannot reactivate old authorization epoch',async()=>{
  let heldDone=false,roleDone=false;
  const held=rpc('m134_test_hold_identity',{p_case:'role'}).then(x=>{heldDone=true;return x;});
  await observeLock(()=>heldDone);
  const change=rpc('m134_test_set_role',{p_role:'academic_auditor'}).then(x=>{roleDone=true;return x;});
  await sleep(150);assert.equal(roleDone,false,'M134_ROLE_CHANGE_BYPASSED_LOCK');
  assert.deepEqual((await held).body,{actorId:STAFF,role:'academic_admin'});
  const changed=await change;assert.equal(changed.status,200,JSON.stringify(changed));assert.equal(changed.body,true);
  assert.equal(await atomic(134),null);assert.equal(await atomic(139),null);
  const restored=await rpc('m134_test_set_role',{p_role:'academic_admin'});
  assert.equal(restored.status,200,JSON.stringify(restored));assert.equal(restored.body,true);
  assert.equal(await atomic(134),null);assert.equal(await atomic(139),null);
  assert.equal((await bootstrap(134)).statusCode,401);
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200);assert.equal(archives.body.length,13);
});
