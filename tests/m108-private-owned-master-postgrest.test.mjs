// M-108 Docker-only least-privilege master function ownership and revoke races.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M108_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const T='10000000-0000-4000-8000-000000000071';
const S='11000000-0000-4000-8000-000000000071';
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const SESSION='9'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function api(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation',
    },
    ...(data!==undefined?{body:JSON.stringify(data)}:{}),
  });
  const text=await response.text();
  let body=null;try{body=text?JSON.parse(text):null;}catch{body=text;}
  return {status:response.status,body};
}
const rpc=(name,data,opts)=>api('rpc/'+name,{method:'POST',data,...opts});
async function rows(table,filter,select){
  const x=await api(table+'?'+filter+'&select='+select);
  assert.equal(x.status,200,JSON.stringify(x));
  return x.body;
}
async function one(table,filter,select){
  const x=await rows(table,filter,select);
  assert.ok(Array.isArray(x)&&x.length===1,JSON.stringify(x));
  return x[0];
}
const epoch=async()=>Number((await one('m082_master_epoch','id=eq.1','revision')).revision);
const master=async(table,id)=>one(table,'id=eq.'+id,'id,code,name,is_active');
const audit=async id=>rows('m107_master_write_audits','request_id=eq.'+id,
  'actor_id,resource,operation,master_id,affected_students,epoch_after');
const write=(resource,operation,id,code,name,active,expected,request,hold=0,session=SESSION)=>
  rpc('m108_guarded_master_write',{
    p_session_digest:session,p_resource:resource,p_operation:operation,
    p_master_id:id,p_code:code,p_name:name,p_active:active,
    p_expected_epoch:expected,p_request_id:request,p_hold_ms:hold
  });
const deny=r=>assert.ok([401,403,404].includes(r.status),
  'M108_PRIVILEGED_MASTER_BYPASS '+JSON.stringify(r));
async function waitForLockedGrant(finished){
  for(let i=0;i<65;i++){
    const x=await rpc('m108_master_grant_lock_active',{});
    assert.equal(x.status,200,JSON.stringify(x));
    if(x.body===true)return;
    if(finished())break;
    await sleep(25);
  }
  throw Error('M108_MASTER_LOCK_NOT_OBSERVED');
}
// Wait for the new postgrest schema after moving the M107 function.
for(let i=0;i<65;i++){
  const x=await rpc('m108_owner_proof',{});
  if(x.status===200&&x.body?.owner==='m108_master_owner')break;
  if(i===64)throw Error('M108_SCHEMA_CACHE_NOT_READY '+JSON.stringify(x));
  await sleep(100);
}
let teacherNow=null,teacherAuditId=null;

test('M-108 private non-superuser owner has no unrelated source/archive access',async()=>{
  const x=await rpc('m108_owner_proof',{});
  assert.equal(x.status,200,JSON.stringify(x));
  assert.deepEqual(x.body,{
    owner:'m108_master_owner',isDefiner:true,isSuperuser:false,
    bypassesRls:false,canLogin:false,canReadStudents:false,
    canInsertArchive:false,canDeleteTeacher:false,
    serviceCanUpdateEpoch:false,privateExposedToAnon:false,
    publicBridgeIsDefiner:false
  });
  deny(await rpc('m107_guarded_master_write',{
    p_session_digest:SESSION,p_resource:'teacher',p_operation:'status',
    p_master_id:T,p_code:null,p_name:null,p_active:true,
    p_expected_epoch:await epoch(),p_request_id:'m108-old-path-block',
    p_hold_ms:0
  }));
  deny(await rpc('m108_owner_proof',{}, {anonymous:true}));
  deny(await rpc('m108_test_revoke_control',{
    p_kind:'subject_grant'
  },{anonymous:true}));
  deny(await rpc('m108_guarded_master_write',{
    p_session_digest:SESSION,p_resource:'teacher',p_operation:'status',
    p_master_id:T,p_code:null,p_name:null,p_active:true,
    p_expected_epoch:await epoch(),p_request_id:'m108-anon-block',p_hold_ms:0
  },{anonymous:true}));
  deny(await api('teachers?id=eq.'+T,{
    method:'PATCH',data:{name:'M108 direct bypass'}
  }));
});

test('M-108 constrained owner still updates both masters, reports fanout and audits actor',async()=>{
  let expected=await epoch();
  const before=await master('teachers',T);
  teacherAuditId='m108-owner-teacher';
  const teacher=await write('teacher','update',T,before.code,
    'M108 Guru Terbatas',null,expected,teacherAuditId);
  assert.equal(teacher.status,200,JSON.stringify(teacher));
  assert.equal(teacher.body?.success,true,JSON.stringify(teacher));
  assert.equal(teacher.body.actorId,ACTOR);
  assert.ok(teacher.body.affectedStudents.includes(A));
  assert.ok(teacher.body.affectedStudents.includes(B));
  assert.equal(await epoch(),++expected);
  teacherNow=await master('teachers',T);
  assert.equal(teacherNow.name,'M108 Guru Terbatas');
  const subBefore=await master('subjects',S);
  const subject=await write('subject','update',S,subBefore.code,
    'M108 Mapel Terbatas',null,expected,'m108-owner-subject');
  assert.equal(subject.status,200,JSON.stringify(subject));
  assert.equal(subject.body?.success,true,JSON.stringify(subject));
  assert.equal(subject.body.actorId,ACTOR);
  assert.ok(subject.body.affectedStudents.includes(A));
  assert.ok(subject.body.affectedStudents.includes(B));
  assert.equal(await epoch(),++expected);
  for(const id of [teacherAuditId,'m108-owner-subject']){
    const a=await audit(id);
    assert.equal(a.length,1,JSON.stringify(a));
    assert.equal(a[0].actor_id,ACTOR);
  }
});

test('M-108 least-privilege actor audit collision still rolls back epoch and source',async()=>{
  assert.ok(teacherNow&&teacherAuditId);
  const before=await epoch();
  const result=await write('teacher','update',T,teacherNow.code,
    'M108 Tidak Boleh Tersimpan',null,before,teacherAuditId);
  assert.ok([400,409].includes(result.status),JSON.stringify(result));
  assert.equal(result.body?.code,'23505',
    'M108_EXPECTED_DUPLICATE_AUDIT '+JSON.stringify(result));
  assert.deepEqual(await master('teachers',T),teacherNow);
  assert.equal(await epoch(),before,'M108_FAILED_AUDIT_LEFT_EPOCH');
  assert.equal((await audit(teacherAuditId)).length,1);
});

test('M-108 global subject grant revoke waits for in-flight writer then denies new write',async()=>{
  const expected=await epoch();
  const current=await master('subjects',S);
  let writerDone=false;
  const writer=write('subject','status',S,null,null,current.is_active,
    expected,'m108-inflight-subject',1200).then(x=>{
      writerDone=true;return x;
    });
  await waitForLockedGrant(()=>writerDone);
  let revokeDone=false;
  const revoke=rpc('m108_test_revoke_control',{p_kind:'subject_grant'})
    .then(x=>{revokeDone=true;return x;});
  await sleep(150);
  assert.equal(revokeDone,false,'M108_GLOBAL_GRANT_REVOCATION_DID_NOT_WAIT');
  const w=await writer;
  assert.equal(w.status,200,JSON.stringify(w));
  assert.equal(w.body?.success,true,JSON.stringify(w));
  const revoked=await revoke;
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.equal(revoked.body,true);
  const after=await epoch();
  assert.equal(after,expected+1);
  const denied=await write('subject','status',S,null,null,current.is_active,
    after,'m108-subject-revoked');
  assert.deepEqual(denied.body,{success:false,code:'STAFF_MASTER_DENIED'});
  assert.equal(await epoch(),after);
  assert.equal((await audit('m108-subject-revoked')).length,0);
});

test('M-108 staff session revocation waits for in-flight teacher write then denies reuse',async()=>{
  const expected=await epoch();
  const current=await master('teachers',T);
  let writerDone=false;
  const writer=write('teacher','status',T,null,null,current.is_active,
    expected,'m108-inflight-teacher',1200).then(x=>{
      writerDone=true;return x;
    });
  await waitForLockedGrant(()=>writerDone);
  let revokeDone=false;
  const revoke=rpc('m108_test_revoke_control',{p_kind:'session'})
    .then(x=>{revokeDone=true;return x;});
  await sleep(150);
  assert.equal(revokeDone,false,'M108_SESSION_REVOCATION_DID_NOT_WAIT');
  const w=await writer;
  assert.equal(w.status,200,JSON.stringify(w));
  assert.equal(w.body?.success,true,JSON.stringify(w));
  const revoked=await revoke;
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.equal(revoked.body,true);
  const after=await epoch();
  assert.equal(after,expected+1);
  const denied=await write('teacher','status',T,null,null,current.is_active,
    after,'m108-session-revoked');
  assert.deepEqual(denied.body,{success:false,code:'STAFF_MASTER_DENIED'});
  assert.equal((await audit('m108-session-revoked')).length,0);
  assert.equal(await epoch(),after);
});
