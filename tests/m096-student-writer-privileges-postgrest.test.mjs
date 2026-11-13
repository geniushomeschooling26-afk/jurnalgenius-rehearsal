// M-096: executable student writer cutover in disposable internal Docker.
// Does NOT establish production-ready staff identity or table security.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M096_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const syntheticAdmin='47000000-0000-4000-8000-000000000001';
const sessionG='9'.repeat(64),revokedA='a'.repeat(64);
const auditorB='b'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function api(path,{method='GET',data,anonymous=false}={}){
  const r=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{})
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:r.status,body:await r.json().catch(()=>null)};
}
const rpc=(name,data={},opts)=>api('rpc/'+name,{method:'POST',data,...opts});
const rename=(session,id,name,req)=>rpc('m096_guarded_student_rename',{
  p_session_digest:session,p_student_id:id,p_new_name:name,p_request_id:req,
});
const student=async id=>{
  const r=await api('students?id=eq.'+id+'&select=id,name');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1);
  return r.body[0];
};
const gate=async id=>{
  const r=await api('m059_student_write_gates?student_id=eq.'+id+
    '&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1);
  return r.body[0].revision;
};
const audit=async requestId=>{
  const r=await api('m096_student_write_audits?request_id=eq.'+
    requestId+'&select=request_id,actor_id,student_id,previous_name,new_name');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
};
async function holderActive(){
  for(let i=0;i<65;i++){
    const r=await rpc('m080_gate_holder_active');
    assert.equal(r.status,200,JSON.stringify(r));
    if(r.body===true)return;
    await sleep(50);
  }
  throw Error('M096_GATE_HOLDER_NEVER_ACTIVE');
}
for(let i=0;i<65;i++){
  const probe=await api('m096_student_write_audits?select=request_id&limit=1');
  if(probe.status===200&&Array.isArray(probe.body))break;
  if(i===64)throw Error('M096_SCHEMA_CACHE_NOT_READY: '+JSON.stringify(probe));
  await sleep(100);
}
let originalName=null,acceptedName=null,revisionAfter=null;

test('M-096 revoking service_role students UPDATE rejects direct PATCH but preserves SELECT',async()=>{
  originalName=(await student(A)).name;
  const bBefore=(await student(B)).name;
  for(const [id,newName] of [[A,'M096_DIRECT_A'],[B,'M096_DIRECT_B']]){
    const patch=await api('students?id=eq.'+id,{
      method:'PATCH',data:{name:newName},
    });
    assert.ok([401,403].includes(patch.status),
      'M096_DIRECT_REST_PATCH_BYPASS: '+JSON.stringify(patch));
  }
  assert.equal((await student(A)).name,originalName);
  assert.equal((await student(B)).name,bBefore);
  const session=await rpc('m047_resolve_staff_session',{
    p_session_digest:sessionG,
  });
  assert.equal(session.status,200,JSON.stringify(session));
  assert.ok(session.body,'M096_SYNTHETIC_ADMIN_SESSION_NOT_RESOLVED');
  assert.equal(session.body.staffId,syntheticAdmin);
  assert.equal(session.body.role,'academic_admin');
});

test('M-096 authorized scoped writer waits for student gate and commits name + gate + actor audit',async()=>{
  const first='m096-first-rename';
  assert.equal((await audit(first)).length,0);
  const startRevision=await gate(A);
  const holder=rpc('m080_hold_student_gate',{p_student_id:A});
  await holderActive();
  let writerDone=false;
  const writer=rename(sessionG,A,'M096_AUTHORIZED',first)
    .then(x=>{writerDone=true;return x;});
  await sleep(250);
  assert.equal(writerDone,false,'M096_WRITER_BYPASSED_HELD_STUDENT_GATE');
  assert.equal((await student(B)).id,B,'M096_STUDENT_B_READ_SHOULD_WORK');
  assert.equal(writerDone,false,'M096_WRITER_NOT_BLOCKED_BY_GATE');
  const held=await holder;
  assert.equal(held.status,200,JSON.stringify(held));
  assert.deepEqual(held.body,{success:true,status:'gate_released'});
  const saved=await writer;
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal(saved.body.success,true,JSON.stringify(saved));
  assert.equal(saved.body.studentId,A);
  assert.equal(saved.body.previousName,originalName);
  assert.equal(saved.body.name,'M096_AUTHORIZED');
  assert.equal(saved.body.gateRevision,startRevision+1);
  assert.equal((await student(A)).name,'M096_AUTHORIZED');
  acceptedName='M096_AUTHORIZED';
  revisionAfter=await gate(A);
  assert.equal(revisionAfter,startRevision+1);
  const events=await audit(first);
  assert.equal(events.length,1);
  assert.equal(events[0].actor_id,syntheticAdmin);
  assert.equal(events[0].student_id,A);
  assert.equal(events[0].previous_name,originalName);
  assert.equal(events[0].new_name,'M096_AUTHORIZED');
});

test('M-096 unauthorised student, old session, auditor and anonymous writer are rejected',async()=>{
  assert.ok(acceptedName);
  for(const [session,id,req] of [
    [sessionG,B,'m096-wrong-student'],
    [revokedA,A,'m096-revoked-session'],
    [auditorB,A,'m096-auditor-readonly'],
  ]){
    const result=await rename(session,id,'M096_DENIED',req);
    assert.equal(result.status,200,JSON.stringify(result));
    assert.deepEqual(result.body,{success:false,code:'STAFF_SCOPE_DENIED'});
    assert.equal((await audit(req)).length,0);
  }
  const malformed=await rename(sessionG,A,'not-an-allowed-name','m096-invalid');
  assert.equal(malformed.status,200,JSON.stringify(malformed));
  assert.deepEqual(malformed.body,{success:false,code:'INVALID_INPUT'});
  const anon=await rpc('m096_guarded_student_rename',{
    p_session_digest:sessionG,p_student_id:A,
    p_new_name:'M096_ANONYMOUS',p_request_id:'m096-anonymous',
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),
    'M096_ANONYMOUS_WRITE_ALLOWED '+JSON.stringify(anon));
  assert.equal((await student(A)).name,acceptedName);
  assert.equal(await gate(A),revisionAfter);
});

test('M-096 duplicate actor audit ID rolls back student UPDATE and gate revision',async()=>{
  assert.ok(acceptedName);
  const attempt=await rename(sessionG,A,'M096_ROLLBACK','m096-first-rename');
  assert.ok([400,409].includes(attempt.status),
    'M096_DUPLICATE_AUDIT_NOT_REJECTED '+JSON.stringify(attempt));
  assert.equal(attempt.body?.code,'23505',
    'M096_EXPECTED_UNIQUE_CONSTRAINT_23505 '+JSON.stringify(attempt));
  assert.equal((await student(A)).name,acceptedName,
    'M096_AUDIT_FAILURE_DID_NOT_ROLLBACK_STUDENT_UPDATE');
  assert.equal(await gate(A),revisionAfter,
    'M096_AUDIT_FAILURE_DID_NOT_ROLLBACK_GATE_REVISION');
  const events=await audit('m096-first-rename');
  assert.equal(events.length,1);
  assert.equal(events[0].new_name,acceptedName);
});
