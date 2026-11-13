// M-109: Disposable Docker staff role epoch and audit-failure race
// against the NON-superuser M-108 private master writer. NEVER PROD.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M109_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const token=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const T='10000000-0000-4000-8000-000000000071';
const ACTOR='47000000-0000-4000-8000-000000000001';
const OLD='9'.repeat(64),FRESH='8'.repeat(64);
const EXPIRED='6'.repeat(64),RESTORED='7'.repeat(64),FINAL='5'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function api(path,{method='GET',data,anonymous=false}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+token}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})
  });
  const raw=await res.text();
  let body=null;try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:res.status,body};
}
const rpc=(name,data={},opts)=>api('rpc/'+name,{method:'POST',data,...opts});
async function one(table,filter,columns){
  const x=await api(table+'?'+filter+'&select='+columns);
  assert.equal(x.status,200,JSON.stringify(x));
  assert.equal(x.body.length,1,JSON.stringify(x));
  return x.body[0];
}
const epoch=async()=>Number((await one('m082_master_epoch','id=eq.1','revision')).revision);
const teacher=()=>one('teachers','id=eq.'+T,'id,code,name,is_active');
const audits=async request=>{
  const r=await api('m107_master_write_audits?request_id=eq.'+request+
    '&select=actor_id,resource,operation,epoch_after');
  assert.equal(r.status,200,JSON.stringify(r));return r.body;
};
const write=(session,expected,requestId,hold=0,active=true)=>
  rpc('m108_guarded_master_write',{
    p_session_digest:session,p_resource:'teacher',p_operation:'status',
    p_master_id:T,p_code:null,p_name:null,p_active:active,
    p_expected_epoch:expected,p_request_id:requestId,p_hold_ms:hold
  });
const staff=()=>rpc('m109_staff_role_epoch',{});
const role=next=>rpc('m109_set_test_staff_role',{p_role:next});
const issue=kind=>rpc('m109_issue_test_admin_session',{p_kind:kind});
const denied=r=>assert.deepEqual(r.body,
  {success:false,code:'STAFF_MASTER_DENIED'},JSON.stringify(r));
async function observeStaffLock(finished){
  // A loaded local Docker engine can delay the writer's initial PostgREST
  // dispatch. Do not assume it acquired the row lock within 65 HTTP polls.
  // Poll longer, but NEVER treat a completed/unobserved write as a pass.
  const start=Date.now();
  let probes=0;
  while(Date.now()-start<15000){
    const x=await rpc('m109_staff_lock_active',{});
    probes++;
    assert.equal(x.status,200,JSON.stringify(x));
    if(x.body===true)return;
    if(finished()){
      throw Error('M109_STAFF_ROW_LOCK_NOT_OBSERVED '+
        'writer_completed_before_observation probes='+probes+
        ' elapsed_ms='+(Date.now()-start));
    }
    await sleep(25);
  }
  throw Error('M109_STAFF_ROW_LOCK_NOT_OBSERVED '+
    'poll_timeout probes='+probes+' elapsed_ms='+(Date.now()-start));
}
for(let i=0;i<75;i++){
  const x=await staff();
  if(x.status===200&&x.body?.role==='academic_admin')break;
  if(i===74)throw Error('M109_SCHEMA_CACHE_NOT_READY '+JSON.stringify(x));
  await sleep(100);
}
let firstRoleEpoch=null,validAuditId='m109-post-restore-audit';

test('M-109 revoked and expired sessions deny, while new synthetic session is valid',async()=>{
  const before=await epoch();
  const admin=await staff();
  assert.equal(admin.status,200,JSON.stringify(admin));
  assert.equal(admin.body.role,'academic_admin');
  assert.equal(admin.body.active,true);
  firstRoleEpoch=admin.body.epoch;
  for(const [session,id] of [
    [OLD,'m109-old-revoked'],
    [EXPIRED,'m109-expired-auth'],
    ['b'.repeat(64),'m109-wrong-role'],
    ['f'.repeat(64),'m109-nonexistent-session']
  ]){
    const r=await write(session,before,id);
    denied(r);
    assert.equal((await audits(id)).length,0);
  }
  assert.equal(await epoch(),before);
  const teacherBefore=await teacher();
  const ok=await write(FRESH,before,'m109-fresh-pre-downgrade',0,
    teacherBefore.is_active);
  assert.equal(ok.status,200,JSON.stringify(ok));
  assert.equal(ok.body?.success,true,JSON.stringify(ok));
  assert.equal(ok.body.actorId,ACTOR);
  assert.equal(await epoch(),before+1);
  assert.equal((await audits('m109-fresh-pre-downgrade')).length,1);
  const forbidden=await api('m047_staff_sessions?select=session_digest');
  assert.ok([401,403,404].includes(forbidden.status),
    'M109_DIRECT_SESSION_TABLE_READABLE '+JSON.stringify(forbidden));
});

test('M-109 role downgrade waits for in-flight private master write then invalidates session',async()=>{
  const before=await epoch();
  const current=await teacher();
  let completed=false;
  const writer=write(FRESH,before,'m109-inflight-role-downgrade',1200,
    current.is_active).then(x=>{completed=true;return x;});
  await observeStaffLock(()=>completed);
  let changed=false;
  const downgrade=role('academic_auditor')
    .then(x=>{changed=true;return x;});
  await sleep(150);
  assert.equal(changed,false,'M109_ROLE_DOWNGRADE_BYPASSED_STAFF_LOCK');
  const result=await writer;
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body?.success,true,JSON.stringify(result));
  const demoted=await downgrade;
  assert.equal(demoted.status,200,JSON.stringify(demoted));
  assert.deepEqual(demoted.body,{
    success:true,role:'academic_auditor',epoch:firstRoleEpoch+1
  });
  assert.equal(await epoch(),before+1);
  const deniedAfter=await write(FRESH,before+1,'m109-demoted-denied');
  denied(deniedAfter);
  assert.equal((await audits('m109-demoted-denied')).length,0);
  assert.equal(await epoch(),before+1);
});

test('M-109 role restoration increments auth epoch but never revives old session',async()=>{
  const restored=await role('academic_admin');
  assert.equal(restored.status,200,JSON.stringify(restored));
  assert.deepEqual(restored.body,{
    success:true,role:'academic_admin',epoch:firstRoleEpoch+2
  });
  const before=await epoch();
  denied(await write(FRESH,before,'m109-restored-stale-denied'));
  assert.equal((await audits('m109-restored-stale-denied')).length,0);
  const issued=await issue('after_restore');
  assert.equal(issued.status,200,JSON.stringify(issued));
  assert.equal(issued.body,true);
  const t=await teacher();
  const success=await write(RESTORED,before,validAuditId,0,t.is_active);
  assert.equal(success.status,200,JSON.stringify(success));
  assert.equal(success.body?.success,true,JSON.stringify(success));
  assert.equal(success.body.actorId,ACTOR);
  assert.equal(await epoch(),before+1);
  assert.equal((await audits(validAuditId)).length,1);
});

test('M-109 audit conflict rollback precedes role downgrade; no stale master or audit',async()=>{
  const beforeEpoch=await epoch();
  const beforeTeacher=await teacher();
  let completed=false;
  const doomed=write(RESTORED,beforeEpoch,validAuditId,1200,
    beforeTeacher.is_active).then(x=>{completed=true;return x;});
  await observeStaffLock(()=>completed);
  let changed=false;
  const downgrade=role('academic_auditor')
    .then(x=>{changed=true;return x;});
  await sleep(150);
  assert.equal(changed,false,'M109_AUDIT_FAILURE_DOWNGRADE_BYPASSED_STAFF_LOCK');
  const failed=await doomed;
  assert.ok([400,409].includes(failed.status),JSON.stringify(failed));
  assert.equal(failed.body?.code,'23505',
    'M109_EXPECTED_AUDIT_COLLISION '+JSON.stringify(failed));
  assert.deepEqual(await teacher(),beforeTeacher);
  assert.equal(await epoch(),beforeEpoch,'M109_ROLLBACK_LEFT_GLOBAL_EPOCH');
  assert.equal((await audits(validAuditId)).length,1);
  const demoted=await downgrade;
  assert.equal(demoted.body?.success,true,JSON.stringify(demoted));
  assert.equal(demoted.body.role,'academic_auditor');
  assert.equal(demoted.body.epoch,firstRoleEpoch+3);
  denied(await write(RESTORED,beforeEpoch,'m109-post-failure-denied'));
  assert.equal((await audits('m109-post-failure-denied')).length,0);
});

test('M-109 renewed session alone restores write access; negative controls stay denied',async()=>{
  const restored=await role('academic_admin');
  assert.deepEqual(restored.body,{
    success:true,role:'academic_admin',epoch:firstRoleEpoch+4
  });
  const before=await epoch();
  denied(await write(RESTORED,before,'m109-previous-session-stale'));
  denied(await write(EXPIRED,before,'m109-expired-after-restore'));
  assert.equal(await epoch(),before);
  assert.equal((await issue('arbitrary')).body,false);
  assert.deepEqual((await role('invented_role')).body,
    {success:false,code:'INVALID_ROLE'});
  assert.deepEqual((await role('academic_admin')).body,
    {success:false,code:'INVALID_ROLE_TRANSITION'});
  const issued=await issue('after_rollback');
  assert.equal(issued.status,200,JSON.stringify(issued));
  assert.equal(issued.body,true);
  const current=await teacher();
  const ok=await write(FINAL,before,'m109-renewed-final',0,current.is_active);
  assert.equal(ok.status,200,JSON.stringify(ok));
  assert.equal(ok.body?.success,true,JSON.stringify(ok));
  assert.equal(await epoch(),before+1);
  assert.equal((await audits('m109-renewed-final')).length,1);
  for(const [name,data] of [
    ['m109_set_test_staff_role',{p_role:'academic_auditor'}],
    ['m109_issue_test_admin_session',{p_kind:'after_restore'}],
    ['m109_staff_role_epoch',{}],
    ['m109_staff_lock_active',{}]
  ]){
    const anon=await rpc(name,data,{anonymous:true});
    assert.ok([401,403,404].includes(anon.status),
      'M109_ANONYMOUS_CONTROL_ACCESS '+name+' '+JSON.stringify(anon));
  }
});
