// M-092: Docker-only staff session, student permission and atomic audit smoke.
// This uses synthetic session digests. It is NOT production authentication.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M092_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const token=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const studentB='20000000-0000-4000-8000-000000000072';
const adminDigest='a'.repeat(64),auditorDigest='b'.repeat(64);
const firstRequest='m092-july-first',reusedRequest='m092-july-reuse';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function request(path,{method='GET',data,anonymous=false}={}){
  const r=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{...(!anonymous?{Authorization:'Bearer '+token}:{}),
      ...(data?{'Content-Type':'application/json'}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:r.status,body:await r.json().catch(()=>null)};
}
const rpc=(name,data,opts)=>request('rpc/'+name,{method:'POST',data,...opts});
const archive=(digest,target,month,snapshot,requestId)=>rpc(
  'm092_archive_with_staff_scope',{
    p_session_digest:digest,p_student_id:target,p_month:month,
    p_snapshot:snapshot,p_request_id:requestId,
  });
const countAudit=async requestId=>{
  const result=await rpc('m092_test_audit_count',{p_request_id:requestId});
  assert.equal(result.status,200,JSON.stringify(result));
  assert.ok(Number.isInteger(result.body));
  return result.body;
};
const rows=async month=>{
  const response=await request('student_report_draft_archives?student_id=eq.'+
    student+'&report_month=eq.'+month+
    '&select=id,snapshot_hash,snapshot_data&order=snapshot_hash.asc');
  assert.equal(response.status,200,JSON.stringify(response));
  assert.ok(Array.isArray(response.body));
  return response.body;
};
const monthSnapshot=(baseSnapshot,month)=>{
  const snapshot=structuredClone(baseSnapshot);
  snapshot.month=month.slice(0,7);
  snapshot.attitudes.month=month.slice(0,7);
  return snapshot;
};

for(let i=0;i<65;i++){
  const probe=await rpc('m092_test_audit_count',{
    p_request_id:'m092-schema-probe',
  });
  if(probe.status===200&&probe.body===0)break;
  if(i===64)throw Error('M092_SCHEMA_CACHE_NOT_READY: '+JSON.stringify(probe));
  await sleep(100);
}
let july=null,firstArchiveId=null;

test('M-092 active admin scoped to student creates one draft and two actor audits',async()=>{
  const june=await rows('2026-06-01');
  assert.equal(june.length,1,'M092_REQUIRES_M089_JUNE_ARCHIVE');
  july=monthSnapshot(june[0].snapshot_data,'2026-07-01');
  assert.equal((await rows('2026-07-01')).length,0);
  assert.equal(await countAudit(firstRequest),0);
  const first=await archive(adminDigest,student,'2026-07-01',july,firstRequest);
  assert.equal(first.status,200,JSON.stringify(first));
  assert.equal(first.body.success,true,JSON.stringify(first));
  assert.equal(first.body.status,'created');
  assert.match(first.body.snapshotHash,/^[a-f0-9]{64}$/);
  firstArchiveId=first.body.id;
  assert.equal(await countAudit(firstRequest),1);
  const reused=await archive(adminDigest,student,'2026-07-01',july,reusedRequest);
  assert.equal(reused.status,200,JSON.stringify(reused));
  assert.equal(reused.body.success,true,JSON.stringify(reused));
  assert.equal(reused.body.status,'reused');
  assert.equal(reused.body.id,firstArchiveId);
  assert.equal(await countAudit(reusedRequest),1);
  const stored=await rows('2026-07-01');
  assert.equal(stored.length,1);
  assert.equal(stored[0].id,firstArchiveId);
  assert.deepEqual(stored[0].snapshot_data,july);
});

test('M-092 auditor, wrong student and unknown staff session are denied',async()=>{
  assert.ok(july);
  for(const [digest,target,id] of [
    [auditorDigest,student,'m092-denied-auditor'],
    [adminDigest,studentB,'m092-denied-cross-student'],
    ['f'.repeat(64),student,'m092-denied-unknown'],
  ]){
    const denied=await archive(digest,target,'2026-07-01',july,id);
    assert.equal(denied.status,200,JSON.stringify(denied));
    assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
    assert.equal(await countAudit(id),0);
  }
  assert.equal((await rows('2026-07-01')).length,1);
});

test('M-092 rejects October stale counselor and rolls back December audit collision',async()=>{
  assert.ok(july);
  // M-049 already inserted August A/B. October has a verified counselor
  // and two journals: copying July (no counselor/journals) MUST fail closed.
  assert.equal((await rows('2026-08-01')).length,1,
    'M092_REQUIRES_M049_AUGUST_SEED');
  const october=monthSnapshot(july,'2026-10-01');
  const stale=await archive(adminDigest,student,'2026-10-01',
    october,'m092-october-stale-source');
  assert.equal(stale.status,200,JSON.stringify(stale));
  assert.deepEqual(stale.body,{success:false,code:'COUNSELOR_CHANGED'});
  assert.equal(await countAudit('m092-october-stale-source'),0);
  assert.equal((await rows('2026-10-01')).length,0);

  // December is unseeded in the local fixtures: no counselor and no journal
  // entries. It reaches the audit unique constraint after archive creation.
  const december=monthSnapshot(july,'2026-12-01');
  assert.equal((await rows('2026-12-01')).length,0);
  const conflict=await archive(adminDigest,student,'2026-12-01',
    december,firstRequest);
  assert.ok([400,409].includes(conflict.status),
    'M092_DUPLICATE_AUDIT_NOT_REJECTED '+JSON.stringify(conflict));
  assert.equal((await rows('2026-12-01')).length,0,
    'M092_AUDIT_FAILURE_DID_NOT_ROLLBACK_ARCHIVE');
  assert.equal(await countAudit(firstRequest),1);
  assert.equal((await rows('2026-08-01')).length,1,
    'M092_PREEXISTING_AUGUST_ARCHIVE_DAMAGED');
  assert.equal((await rows('2026-07-01')).length,1);
});

test('M-092 revoked staff session and anonymous callers are denied',async()=>{
  assert.ok(july);
  const revoked=await rpc('m047_revoke_staff_session',{
    p_session_digest:adminDigest,
  });
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.equal(revoked.body,true);
  const denied=await archive(adminDigest,student,'2026-09-01',
    monthSnapshot(july,'2026-09-01'),'m092-after-revoke');
  assert.equal(denied.status,200,JSON.stringify(denied));
  assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal(await countAudit('m092-after-revoke'),0);
  const anon=await rpc('m092_archive_with_staff_scope',{
    p_session_digest:adminDigest,p_student_id:student,
    p_month:'2026-09-01',p_snapshot:july,p_request_id:'m092-anon',
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),
    'M092_ANONYMOUS_ARCHIVE_ALLOWED '+JSON.stringify(anon));
  assert.equal((await rows('2026-09-01')).length,0);
});
