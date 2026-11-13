// M-093: real HTTP concurrency, disposable Docker-only staff revocation races.
// The held owner is test postgres: NEVER interpret as production authorization.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M093_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=unsigned+'.'+crypto.createHmac('sha256',secret)
  .update(unsigned).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const admin='47000000-0000-4000-8000-000000000001';
const sessionC='c'.repeat(64),sessionD='d'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function request(path,{method='GET',data,anonymous=false,prefer}={}){
  const r=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
      ...(prefer?{Prefer:prefer}:{})
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:r.status,body:await r.json().catch(()=>null)};
}
const rpc=(name,data,opts)=>request('rpc/'+name,{method:'POST',data,...opts});
const archiveRows=async month=>{
  const r=await request('student_report_draft_archives?student_id=eq.'+
    student+'&report_month=eq.'+month+
    '&select=id,snapshot_hash,snapshot_data');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
};
const countAudit=async id=>{
  const r=await rpc('m092_test_audit_count',{p_request_id:id});
  assert.equal(r.status,200,JSON.stringify(r));
  return r.body;
};
async function waitForActive(){
  for(let i=0;i<60;i++){
    const r=await rpc('m093_scoped_reader_active',{});
    if(r.status===200&&r.body===true)return;
    await sleep(60);
  }
  throw Error('M093_SCOPED_READER_NEVER_ACQUIRED_LOCKS');
}
const held=(digest,month,snapshot,id)=>rpc('m093_hold_then_archive',{
  p_session_digest:digest,p_student_id:student,p_month:month,
  p_snapshot:snapshot,p_request_id:id,p_hold_seconds:4,
});
const fresh=(from,month)=>{
  const s=structuredClone(from);
  s.month=month.slice(0,7);
  s.attitudes.month=month.slice(0,7);
  return s;
};
let baseSnapshot=null;
for(let i=0;i<65;i++){
  const r=await rpc('m093_scoped_reader_active',{});
  if(r.status===200&&r.body===false)break;
  if(i===64)throw Error('M093_SCHEMA_CACHE_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}

test('M-093 revoking a session waits for earlier authorized archive transaction',async()=>{
  const july=await archiveRows('2026-07-01');
  assert.equal(july.length,1,'M093_REQUIRES_M092_JULY_DRAFT');
  baseSnapshot=july[0].snapshot_data;
  const march=fresh(baseSnapshot,'2026-03-01');
  assert.equal((await archiveRows('2026-03-01')).length,0);
  const requestId='m093-march-active';
  const inFlight=held(sessionC,'2026-03-01',march,requestId);
  await waitForActive();
  let revokeCompleted=false;
  const revocation=rpc('m047_revoke_staff_session',{
    p_session_digest:sessionC,
  }).then(r=>{revokeCompleted=true;return r;});
  await sleep(250);
  assert.equal(revokeCompleted,false,
    'M093_SESSION_REVOKED_BEFORE_AUTHORIZED_TRANSACTION_COMMIT');
  const done=await inFlight;
  assert.equal(done.status,200,JSON.stringify(done));
  assert.equal(done.body.success,true,JSON.stringify(done));
  assert.equal(done.body.status,'created');
  assert.equal((await archiveRows('2026-03-01')).length,1);
  assert.equal(await countAudit(requestId),1);
  const revoked=await revocation;
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.equal(revoked.body,true);
  const after=await rpc('m092_archive_with_staff_scope',{
    p_session_digest:sessionC,p_student_id:student,
    p_month:'2026-02-01',p_snapshot:fresh(baseSnapshot,'2026-02-01'),
    p_request_id:'m093-post-session-revoke',
  });
  assert.equal(after.status,200,JSON.stringify(after));
  assert.deepEqual(after.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal(await countAudit('m093-post-session-revoke'),0);
});

test('M-093 deleting student scope waits for earlier authorized archive and then denies',async()=>{
  assert.ok(baseSnapshot,'prior M-093 test required');
  const january=fresh(baseSnapshot,'2026-01-01');
  assert.equal((await archiveRows('2026-01-01')).length,0);
  const requestId='m093-january-active';
  const inFlight=held(sessionD,'2026-01-01',january,requestId);
  await waitForActive();
  let deletionCompleted=false;
  const scope='m049_staff_student_scopes?staff_id=eq.'+admin+
    '&student_id=eq.'+student+'&select=staff_id,student_id';
  const removal=request(scope,{method:'DELETE',prefer:'return=representation'})
    .then(r=>{deletionCompleted=true;return r;});
  await sleep(250);
  assert.equal(deletionCompleted,false,
    'M093_SCOPE_REVOKED_BEFORE_AUTHORIZED_TRANSACTION_COMMIT');
  const done=await inFlight;
  assert.equal(done.status,200,JSON.stringify(done));
  assert.equal(done.body.success,true,JSON.stringify(done));
  assert.equal(done.body.status,'created');
  assert.equal((await archiveRows('2026-01-01')).length,1);
  assert.equal(await countAudit(requestId),1);
  const removed=await removal;
  assert.equal(removed.status,200,JSON.stringify(removed));
  assert.equal(removed.body.length,1);
  assert.equal(removed.body[0].student_id,student);
  const after=await rpc('m092_archive_with_staff_scope',{
    p_session_digest:sessionD,p_student_id:student,
    p_month:'2026-02-01',p_snapshot:fresh(baseSnapshot,'2026-02-01'),
    p_request_id:'m093-post-scope-revoke',
  });
  assert.equal(after.status,200,JSON.stringify(after));
  assert.deepEqual(after.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal(await countAudit('m093-post-scope-revoke'),0);
});

test('M-093 hold RPC rejects anonymous and malformed hold duration',async()=>{
  assert.ok(baseSnapshot);
  const payload={p_session_digest:sessionD,p_student_id:student,
    p_month:'2026-01-01',p_snapshot:fresh(baseSnapshot,'2026-01-01'),
    p_request_id:'m093-bad-hold',p_hold_seconds:0};
  const malformed=await rpc('m093_hold_then_archive',payload);
  assert.equal(malformed.status,200,JSON.stringify(malformed));
  assert.deepEqual(malformed.body,{success:false,code:'INVALID_INPUT'});
  const denied=await rpc('m093_hold_then_archive',{
    ...payload,p_hold_seconds:3,
  },{anonymous:true});
  assert.ok([401,403,404].includes(denied.status),
    'M093_ANONYMOUS_HOLD_ALLOWED: '+JSON.stringify(denied));
  assert.equal(await countAudit('m093-bad-hold'),0);
});
