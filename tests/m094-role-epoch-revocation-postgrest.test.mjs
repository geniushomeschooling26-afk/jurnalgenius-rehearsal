// M-094: disposable PostgREST role-change race / stale auth_epoch proof.
// All identities, sessions and student records are fake; NEVER PROD.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M094_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const token=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const sessionE='e'.repeat(64),sessionF='f'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function api(path,{method='GET',data,anonymous=false}={}){
  const resp=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+token}:{}),
      ...(data?{'Content-Type':'application/json'}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:resp.status,body:await resp.json().catch(()=>null)};
}
const rpc=(name,data={},options)=>api('rpc/'+name,{method:'POST',data,...options});
const monthRows=async month=>{
  const res=await api('student_report_draft_archives?student_id=eq.'+
    student+'&report_month=eq.'+month+'&select=id,snapshot_data,snapshot_hash');
  assert.equal(res.status,200,JSON.stringify(res));
  assert.ok(Array.isArray(res.body));
  return res.body;
};
const auditCount=async id=>{
  const r=await rpc('m092_test_audit_count',{p_request_id:id});
  assert.equal(r.status,200,JSON.stringify(r));
  return r.body;
};
const fromMonth=(baseData,month)=>{
  const s=structuredClone(baseData);
  s.month=month.slice(0,7);
  s.attitudes.month=month.slice(0,7);
  return s;
};
const held=(session,month,snapshot,requestId)=>rpc('m093_hold_then_archive',{
  p_session_digest:session,p_student_id:student,p_month:month,
  p_snapshot:snapshot,p_request_id:requestId,p_hold_seconds:4,
});
const archive=(session,month,snapshot,requestId)=>rpc('m092_archive_with_staff_scope',{
  p_session_digest:session,p_student_id:student,p_month:month,
  p_snapshot:snapshot,p_request_id:requestId,
});
async function waitLock(){
  for(let i=0;i<65;i++){
    const r=await rpc('m093_scoped_reader_active');
    if(r.status===200&&r.body===true)return;
    await sleep(60);
  }
  throw Error('M094_SCOPED_READER_LOCK_NOT_OBSERVED');
}
for(let i=0;i<65;i++){
  const probe=await rpc('m094_test_admin_epoch');
  if(probe.status===200&&probe.body?.role==='academic_admin')break;
  if(i===64)throw Error('M094_SCHEMA_CACHE_NOT_READY '+JSON.stringify(probe));
  await sleep(100);
}
let baseSnapshot=null;

test('M-094 role downgrade waits for archive; role restore never revives stale session',async()=>{
  const july=await monthRows('2026-07-01');
  assert.equal(july.length,1,'M094_REQUIRES_M092_JULY_DRAFT');
  baseSnapshot=july[0].snapshot_data;
  const baseline=await rpc('m094_test_admin_epoch');
  assert.equal(baseline.status,200,JSON.stringify(baseline));
  assert.equal(baseline.body.role,'academic_admin');
  assert.ok(Number.isInteger(baseline.body.epoch));
  const feb=fromMonth(baseSnapshot,'2027-02-01');
  assert.equal((await monthRows('2027-02-01')).length,0);
  const id='m094-feb-role-race';
  const inFlight=held(sessionE,'2027-02-01',feb,id);
  await waitLock();
  let roleChangeFinished=false;
  const downgrade=rpc('m094_set_test_staff_role',{
    p_role:'academic_auditor',
  }).then(r=>{roleChangeFinished=true;return r;});
  await sleep(250);
  assert.equal(roleChangeFinished,false,
    'M094_ROLE_CHANGED_BEFORE_AUTHORIZED_ARCHIVE_COMMIT');
  const committed=await inFlight;
  assert.equal(committed.status,200,JSON.stringify(committed));
  assert.equal(committed.body.success,true,JSON.stringify(committed));
  assert.equal(committed.body.status,'created');
  assert.equal((await monthRows('2027-02-01')).length,1);
  assert.equal(await auditCount(id),1);
  const changed=await downgrade;
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.deepEqual(changed.body,{
    success:true,role:'academic_auditor',epoch:baseline.body.epoch+1,
  });
  const afterDowngrade=await archive(sessionE,'2027-03-01',
    fromMonth(baseSnapshot,'2027-03-01'),'m094-after-downgrade');
  assert.equal(afterDowngrade.status,200,JSON.stringify(afterDowngrade));
  assert.deepEqual(afterDowngrade.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const restored=await rpc('m094_set_test_staff_role',{p_role:'academic_admin'});
  assert.equal(restored.status,200,JSON.stringify(restored));
  assert.deepEqual(restored.body,{
    success:true,role:'academic_admin',epoch:baseline.body.epoch+2,
  });
  const oldSession=await rpc('m047_resolve_staff_session',{
    p_session_digest:sessionE,
  });
  assert.equal(oldSession.status,200,JSON.stringify(oldSession));
  assert.equal(oldSession.body,null,'M094_STALE_SESSION_REACTIVATED_AFTER_ROLE_RESTORE');
  const denied=await archive(sessionE,'2027-03-01',
    fromMonth(baseSnapshot,'2027-03-01'),'m094-after-restore');
  assert.equal(denied.status,200,JSON.stringify(denied));
  assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal((await monthRows('2027-03-01')).length,0);
  const fresh=await rpc('m047_issue_staff_session',{
    p_session_digest:sessionF,
    p_staff_id:'47000000-0000-4000-8000-000000000001',
  });
  assert.equal(fresh.status,200,JSON.stringify(fresh));
  assert.equal(fresh.body,true);
});

test('M-094 revocation waits even when in-flight audit fails and archive rolls back',async()=>{
  assert.ok(baseSnapshot,'M-094 first test must issue fresh session F');
  // September has a verified counselor and journal in the synthetic
  // source fixture. A July snapshot MUST be rejected before audit insert.
  const september=fromMonth(baseSnapshot,'2026-09-01');
  assert.equal((await monthRows('2026-09-01')).length,0);
  const sourceReject=await archive(sessionF,'2026-09-01',september,
    'm094-september-stale-source');
  assert.equal(sourceReject.status,200,JSON.stringify(sourceReject));
  assert.deepEqual(sourceReject.body,{success:false,code:'COUNSELOR_CHANGED'});
  assert.equal((await monthRows('2026-09-01')).length,0);
  assert.equal(await auditCount('m094-september-stale-source'),0);

  // December has no counselor/journal in the fixture. M-092 previously
  // attempted December but rolled back the archive on an audit collision.
  // It can therefore reach the audit unique key without a source mismatch.
  const december=fromMonth(baseSnapshot,'2026-12-01');
  assert.equal((await monthRows('2026-12-01')).length,0);
  const dupId='m092-july-first';
  assert.equal(await auditCount(dupId),1);
  const inFlight=held(sessionF,'2026-12-01',december,dupId);
  await waitLock();
  let revokedAlready=false;
  const revoke=rpc('m047_revoke_staff_session',{
    p_session_digest:sessionF,
  }).then(r=>{revokedAlready=true;return r;});
  await sleep(250);
  assert.equal(revokedAlready,false,
    'M094_REVOKED_WHILE_FAILED_ARCHIVE_STILL_HELD_LOCKS');
  const failed=await inFlight;
  assert.ok([400,409].includes(failed.status),
    'M094_DUPLICATE_AUDIT_DID_NOT_FAIL '+JSON.stringify(failed));
  assert.equal(failed.body?.code,'23505',
    'M094_EXPECTED_AUDIT_UNIQUE_23505 '+JSON.stringify(failed));
  assert.equal((await monthRows('2026-12-01')).length,0,
    'M094_AUDIT_ROLLBACK_LEFT_ORPHAN_ARCHIVE');
  assert.equal((await monthRows('2026-09-01')).length,0,
    'M094_STALE_SOURCE_MUST_NOT_CREATE_ARCHIVE');
  assert.equal(await auditCount(dupId),1);
  const revoked=await revoke;
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.equal(revoked.body,true);
  const after=await archive(sessionF,'2027-03-01',
    fromMonth(baseSnapshot,'2027-03-01'),'m094-post-rollback-revoke');
  assert.equal(after.status,200,JSON.stringify(after));
  assert.deepEqual(after.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal(await auditCount('m094-post-rollback-revoke'),0);
});

test('M-094 role-mutation helper rejects invalid roles and anonymous callers',async()=>{
  const invalid=await rpc('m094_set_test_staff_role',{p_role:'superuser'});
  assert.equal(invalid.status,200,JSON.stringify(invalid));
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_ROLE'});
  const anon=await rpc('m094_set_test_staff_role',
    {p_role:'academic_auditor'},{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),
    'M094_ANON_ROLE_CHANGE_ALLOWED '+JSON.stringify(anon));
  const state=await rpc('m094_test_admin_epoch');
  assert.equal(state.status,200,JSON.stringify(state));
  assert.equal(state.body.role,'academic_admin');
});
