// M-124: pre-insert student identity reservation + audit, Docker-only.
// Requires M-097 denied direct student DML, M-123 completed, M-122 not yet run.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {STAFF_SESSION_COOKIE,staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32
  ||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY
  ||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M124_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const ACTOR='47000000-0000-4000-8000-000000000001';
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
const digest=n=>staffSessionDigestFromRequest({
  headers:{cookie:STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url')}
});
async function api(path,{method='GET',data,anonymous=false}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await res.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:res.status,body};
}
const rpc=(name,data={},opts={})=>api('rpc/'+name,{method:'POST',data,...opts});
const create=(code,requestId,params={})=>rpc('m124_guarded_student_create',{
  p_session_digest:digest(46),p_code:code,p_name:'M124 Fiktif '+code,
  p_level:'SD',p_category:'SD',p_display_all:false,
  p_request_id:requestId,p_hold_ms:0,...params,
});
const audits=id=>api('m124_student_create_audits?request_id=eq.'+id+
  '&select=request_id,actor_id,student_id,code,category');
const byCode=(code,category='SD')=>api('students?code=eq.'+code+
  '&category=eq.'+category+'&select=id,code,name,category');
const gate=id=>api('m059_student_write_gates?student_id=eq.'+id+
  '&select=revision');
async function lockObserved(completed){
  for(let i=0;i<65;i++){
    const out=await rpc('m124_preinsert_lock_active');
    assert.equal(out.status,200,JSON.stringify(out));
    if(out.body===true)return;
    if(completed())break;
    await sleep(25);
  }
  throw Error('M124_ABSENT_STUDENT_IDENTITY_LOCK_NOT_OBSERVED');
}
for(let i=0;i<75;i++){
  const r=await rpc('m124_preinsert_lock_active');
  if(r.status===200&&typeof r.body==='boolean')break;
  if(i===74)throw Error('M124_SCHEMA_CACHE_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}

test('M-124 direct student POST/PATCH/DELETE and privileged reservation lookup remain denied',async()=>{
  for(const [method,path,data] of [
    ['POST','students',{code:'M124-DIRECT',name:'Forbidden',level:'SD',category:'SD'}],
    ['PATCH','students?code=eq.M010-S1',{name:'Forbidden'}],
    ['DELETE','students?code=eq.M010-S1',undefined],
  ]){
    const res=await api(path,{method,data});
    assert.ok([401,403,404].includes(res.status),JSON.stringify(res));
  }
  for(const table of ['m047_staff_sessions','m124_student_create_grants']){
    const res=await api(table+'?select=*');
    assert.ok([401,403,404].includes(res.status),JSON.stringify(res));
  }
  for(const fn of ['m124_guarded_student_create','m124_preinsert_lock_active']){
    const res=await rpc(fn,fn==='m124_guarded_student_create'?{
      p_session_digest:digest(46),p_code:'M124-ANON',
      p_name:'Anon',p_level:'SD',p_category:'SD',p_display_all:false,
      p_request_id:'m124-anon-should-deny',p_hold_ms:0,
    }:{},{anonymous:true});
    assert.ok([401,403,404].includes(res.status),JSON.stringify(res));
  }
});

test('M-124 authorization refuses missing global create category, stale session and malformed inputs',async()=>{
  for(const [code,requestId,extra,want] of [
    ['M124-NO-GRANT','m124-no-global-grant',{p_category:'SMA',p_level:'SMA'},'STAFF_CREATE_DENIED'],
    ['M124-OLD-TOKEN','m124-old-token',{p_session_digest:digest(42)},'STAFF_CREATE_DENIED'],
    ['M124-AUDITOR','m124-auditor',{p_session_digest:digest(45)},'STAFF_CREATE_DENIED'],
    ['bad lowercase','m124-bad-lower',{},'INVALID_INPUT'],
    ['M124-MISMATCH','m124-level-mismatch',{p_category:'SMP',p_level:'SD'},'INVALID_INPUT'],
    ['M124-MISSING','m124-missing-req',{p_request_id:'?'},'INVALID_INPUT'],
  ]){
    const res=await create(code,requestId,extra);
    assert.equal(res.status,200,JSON.stringify(res));
    assert.deepEqual(res.body,{success:false,code:want});
    assert.equal((await byCode(code,extra.p_category||'SD')).body.length,0);
  }
});

test('M-124 concurrent same (code,category) serializes before INSERT; unrelated identity proceeds',async()=>{
  const firstCode='M124-RACE-SD';
  const firstReq='m124-create-race-first',secondReq='m124-create-race-second';
  let firstDone=false,secondDone=false,unrelatedDone=false;
  const first=create(firstCode,firstReq,{p_hold_ms:1200})
    .then(v=>{firstDone=true;return v;});
  await lockObserved(()=>firstDone);
  const second=create(firstCode,secondReq,{p_session_digest:digest(47)})
    .then(v=>{secondDone=true;return v;});
  const unrelated=create('M124-OTHER-SD','m124-create-other-sd',{
    p_session_digest:digest(47),
  }).then(v=>{unrelatedDone=true;return v;});
  await sleep(200);
  assert.equal(firstDone,false,'M124_FIRST_RESERVATION_RELEASED_TOO_EARLY');
  assert.equal(secondDone,false,'M124_DUPLICATE_BYPASSED_RESERVATION');
  assert.equal(unrelatedDone,true,'M124_UNRELATED_CODE_WRITER_WAS_GLOBAL_LOCKED');
  const other=await unrelated;
  assert.equal(other.status,200,JSON.stringify(other));
  assert.equal(other.body?.success,true,JSON.stringify(other));
  const saved=await first;
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal(saved.body?.success,true,JSON.stringify(saved));
  assert.equal(saved.body.actorId,ACTOR);
  assert.equal(saved.body.code,firstCode);
  assert.equal(saved.body.gateRevision,0);
  const duplicate=await second;
  assert.equal(duplicate.status,200,JSON.stringify(duplicate));
  assert.deepEqual(duplicate.body,{success:false,code:'STUDENT_DUPLICATE'});
  const rows=await byCode(firstCode);
  assert.equal(rows.status,200);
  assert.equal(rows.body.length,1);
  assert.equal(rows.body[0].id,saved.body.studentId);
  assert.deepEqual((await gate(saved.body.studentId)).body,[{revision:0}]);
  assert.equal((await audits(firstReq)).body.length,1);
  assert.equal((await audits(secondReq)).body.length,0);
  assert.equal((await audits('m124-create-other-sd')).body.length,1);
});

test('M-124 same code in distinct category has independent identity and own audit',async()=>{
  const code='M124-RACE-SD',req='m124-create-independent';
  const result=await create(code,req,{
    p_level:'SD',p_category:'Independent',p_display_all:true,
  });
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body?.success,true,JSON.stringify(result));
  assert.equal(result.body.category,'Independent');
  const independent=await byCode(code,'Independent'),sd=await byCode(code);
  assert.equal(independent.body.length,1);
  assert.equal(sd.body.length,1);
  assert.notEqual(independent.body[0].id,sd.body[0].id);
  assert.equal((await audits(req)).body.length,1);
  assert.deepEqual((await gate(result.body.studentId)).body,[{revision:0}]);
});

test('M-124 audit collision atomically rolls back new student and its gate',async()=>{
  const code='M124-ROLLBACK';
  const failed=await create(code,'m124-create-race-first');
  assert.ok([400,409].includes(failed.status),JSON.stringify(failed));
  assert.equal(failed.body?.code,'23505',JSON.stringify(failed));
  assert.equal((await byCode(code)).body.length,0);
  assert.equal((await audits('m124-create-race-first')).body.length,1);
  const noAudit=await audits('m124-collision-should-not-create');
  assert.equal(noAudit.body.length,0);
  // The newly-generated UUID is rolled back with INSERT and cannot
  // leave an orphan m059_student_write_gates foreign-key row.
  const rawGate=await api('m059_student_write_gates?select=student_id');
  assert.equal(rawGate.status,200,JSON.stringify(rawGate));
  for(const item of rawGate.body){
    const exists=await api('students?id=eq.'+item.student_id+'&select=id');
    assert.equal(exists.status,200,JSON.stringify(exists));
    assert.equal(exists.body.length,1);
  }
});

test('M-124 leaves M-123 teacher GET and M-122 fresh sessions intact, no archives added',async()=>{
  const master=await rpc('m116_master_list_for_staff',{
    p_session_digest:digest(47),p_resource:'teacher',
  });
  assert.equal(master.status,200,JSON.stringify(master));
  assert.equal(master.body?.success,true,JSON.stringify(master));
  assert.equal(master.body?.actorId,ACTOR);
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200,JSON.stringify(archives));
  assert.equal(archives.body.length,13);
  for(const n of [46,47]){
    const r=await rpc('m121_master_bootstrap_for_staff',{
      p_session_digest:digest(n),
    });
    assert.equal(r.status,200,JSON.stringify(r));
    assert.equal(r.body?.actorId,ACTOR);
  }
});
