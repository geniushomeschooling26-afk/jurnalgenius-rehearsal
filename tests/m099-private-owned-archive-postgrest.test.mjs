// M-099: private non-superuser archive PILOT, not a full report producer.
// Synthetic private schema + fake sessions in internal disposable Docker ONLY.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M099_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const ADMIN='d'.repeat(64),AUDITOR='e'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function request(path,{method='GET',data,anonymous=false}={}){
  const r=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:r.status,body:await r.json().catch(()=>null)};
}
const rpc=(name,data={},opts)=>request('rpc/'+name,{
  method:'POST',data,...opts,
});
const archive=(digest,student,month,requestId,extra={})=>rpc(
  'm099_pilot_archive',{
    p_session_digest:digest,p_student_id:student,
    p_month:month,p_request_id:requestId,p_hold_ms:0,...extra,
  });
const inspect=(student,month,requestId)=>rpc('m099_pilot_inspect',{
  p_student_id:student,p_month:month,p_request_id:requestId,
});
for(let i=0;i<65;i++){
  const p=await rpc('m099_pilot_owner_permissions');
  if(p.status===200&&p.body?.canLogin===false)break;
  if(i===64)throw Error('M099_SCHEMA_CACHE_NOT_READY: '+JSON.stringify(p));
  await sleep(100);
}
let julyArchive=null;

test('M-099 restricted non-superuser function owner creates/reuses DB-derived minimal draft and actor audits',async()=>{
  const perms=await rpc('m099_pilot_owner_permissions');
  assert.equal(perms.status,200,JSON.stringify(perms));
  assert.deepEqual(perms.body,{
    isSuperuser:false,bypassesRls:false,canLogin:false,
    functionOwner:'m099_pilot_owner',functionIsDefiner:true,
    canReadRealStudents:false,canWriteRealArchives:false,
    canWriteRealStudents:false,
  },'M099_PILOT_ROLE_HAS_UNNEEDED_SCHOOL_PRIVILEGES');
  const created=await archive(ADMIN,A,'2027-01-01','m099-january-create');
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body.success,true,JSON.stringify(created));
  assert.equal(created.body.status,'created');
  assert.equal(created.body.studentId,A);
  assert.equal(created.body.reportMonth,'2027-01-01');
  assert.equal(created.body.actorId,ACTOR);
  assert.equal(created.body.reportType,'internal_preview');
  assert.equal(created.body.finalized,false);
  assert.equal(created.body.issuable,false);
  assert.match(created.body.id,/^[a-f0-9-]{36}$/i);
  assert.match(created.body.auditId,/^[a-f0-9-]{36}$/i);
  assert.match(created.body.snapshotHash,/^[a-f0-9]{64}$/);
  julyArchive=created.body.id;
  const readback=await inspect(A,'2027-01-01','m099-january-create');
  assert.equal(readback.status,200,JSON.stringify(readback));
  assert.equal(readback.body.archiveCount,1);
  assert.equal(readback.body.auditCount,1);
  assert.equal(readback.body.storedName,'M099_SYNTHETIC_STUDENT');
  assert.equal(readback.body.sourceName,'M099_SYNTHETIC_STUDENT');

  const reused=await archive(ADMIN,A,'2027-01-01','m099-january-reused');
  assert.equal(reused.status,200,JSON.stringify(reused));
  assert.equal(reused.body.success,true);
  assert.equal(reused.body.status,'reused');
  assert.equal(reused.body.id,julyArchive);
  assert.equal(reused.body.snapshotHash,created.body.snapshotHash);
  assert.notEqual(reused.body.auditId,created.body.auditId);
  const after=await inspect(A,'2027-01-01','m099-january-reused');
  assert.equal(after.body.archiveCount,1);
  assert.equal(after.body.auditCount,1);
});

test('M-099 rejects wrong student, read-only auditor, and browser snapshot injection',async()=>{
  assert.ok(julyArchive);
  for(const [digest,student,requestId] of [
    [ADMIN,B,'m099-denied-wrong-student'],
    [AUDITOR,A,'m099-denied-auditor'],
    ['f'.repeat(64),A,'m099-denied-unknown'],
  ]){
    const r=await archive(digest,student,'2027-02-01',requestId);
    assert.equal(r.status,200,JSON.stringify(r));
    assert.deepEqual(r.body,{success:false,code:'STAFF_SCOPE_DENIED'});
    const check=await inspect(student,'2027-02-01',requestId);
    assert.equal(check.body.archiveCount,0);
    assert.equal(check.body.auditCount,0);
  }
  const forged=await archive(ADMIN,A,'2027-02-01',
    'm099-injected-snapshot',{p_snapshot:{student:{name:'FORGED'}}});
  assert.ok([400,404].includes(forged.status),
    'M099_CALLER_SNAPSHOT_PARAMETER_ACCEPTED '+JSON.stringify(forged));
  const blocked=await rpc('m099_pilot_archive',{
    p_session_digest:ADMIN,p_student_id:A,p_month:'2027-03-01',
    p_request_id:'m099-anon-denied',p_hold_ms:0,
  },{anonymous:true});
  assert.ok([401,403,404].includes(blocked.status),
    'M099_ANONYMOUS_ARCHIVE_ALLOWED '+JSON.stringify(blocked));
});

test('M-099 duplicate actor audit ID rolls back newly inserted archive; revocation denies later request',async()=>{
  assert.ok(julyArchive);
  const failed=await archive(ADMIN,A,'2027-04-01','m099-january-create');
  assert.ok([400,409].includes(failed.status),
    'M099_DUPLICATE_AUDIT_NOT_REJECTED '+JSON.stringify(failed));
  assert.equal(failed.body?.code,'23505',
    'M099_EXPECTED_UNIQUE_AUDIT_23505 '+JSON.stringify(failed));
  const absent=await inspect(A,'2027-04-01','m099-january-create');
  assert.equal(absent.status,200,JSON.stringify(absent));
  assert.equal(absent.body.archiveCount,0,
    'M099_FAILED_AUDIT_LEFT_ORPHAN_PRIVATE_ARCHIVE');
  assert.equal(absent.body.auditCount,1,
    'M099_DUPLICATE_AUDIT_DAMAGED_ORIGINAL');
  const revoked=await rpc('m099_pilot_revoke',{p_session_digest:ADMIN});
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.equal(revoked.body,true);
  const denied=await archive(ADMIN,A,'2027-05-01','m099-after-revoke');
  assert.equal(denied.status,200,JSON.stringify(denied));
  assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const check=await inspect(A,'2027-05-01','m099-after-revoke');
  assert.equal(check.body.archiveCount,0);
  assert.equal(check.body.auditCount,0);
});
