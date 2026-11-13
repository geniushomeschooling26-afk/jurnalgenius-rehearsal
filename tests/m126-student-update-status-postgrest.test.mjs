// M-126 CI-ONLY student UPDATE/STATUS transaction proof, PostgREST HTTP.
// Requires disposable M-124/M-125, BEFORE M-122 revocation.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {STAFF_SESSION_COOKIE,staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32
  ||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY
  ||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M126_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
const digest=n=>staffSessionDigestFromRequest({
  headers:{cookie:STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url')}
});
async function api(path,{method='GET',data,anonymous=false}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(25000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const text=await res.text();
  let body;
  try{body=text?JSON.parse(text):null;}catch{body=text;}
  return {status:res.status,body};
}
const rpc=(name,data={},opts={})=>api('rpc/'+name,{method:'POST',data,...opts});
const student=id=>api('students?id=eq.'+id+
  '&select=id,code,name,level,category,display_all,is_active');
const audits=()=>api('m126_student_mutation_audits?select=request_id,actor_id,student_id,action,before_state,after_state,gate_revision&order=created_at.asc');
async function gate(id){
  const r=await api('m059_student_write_gates?student_id=eq.'+id+'&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1,JSON.stringify(r));
  return r.body[0].revision;
}
function mutate(id,action,expected,requestId,{
  token=46,code=null,name=null,level=null,category=null,
  displayAll=null,isActive=null,hold=0,
}={}){
  return rpc('m126_guarded_student_mutate',{
    p_session_digest:digest(token),p_student_id:id,p_action:action,
    p_code:code,p_name:name,p_level:level,p_category:category,
    p_display_all:displayAll,p_is_active:isActive,
    p_expected_revision:expected,p_request_id:requestId,p_hold_ms:hold,
  });
}
const upd=(id,rev,requestId,opts={})=>mutate(id,'update',rev,requestId,{
  code:'M126-A-SD',name:'M126 Student Updated',level:'SD',
  category:'SD',displayAll:false,...opts});
const status=(id,rev,requestId,active,opts={})=>mutate(
  id,'status',rev,requestId,{isActive:active,...opts});
for(let i=0;i<75;i++){
  const p=await status(A,0,'m126-schema-probe',false,{token:42});
  if(p.status===200&&p.body?.code==='STAFF_SCOPE_DENIED')break;
  if(i===74)throw Error('M126_SCHEMA_NOT_READY '+JSON.stringify(p));
  await sleep(100);
}

test('M-126 private owner restricts direct DML and anon cannot invoke scoped mutation',async()=>{
  for(const [method,path,data] of [
    ['POST','students',{code:'M126-DIRECT',name:'Forbidden',category:'SD',level:'SD'}],
    ['PATCH','students?id=eq.'+A,{name:'Forbidden'}],
    ['DELETE','students?id=eq.'+A,undefined],
  ]){
    const r=await api(path,{method,data});
    assert.ok([401,403,404].includes(r.status),JSON.stringify(r));
  }
  const denied=await rpc('m126_guarded_student_mutate',{
    p_session_digest:digest(46),p_student_id:A,p_action:'status',
    p_code:null,p_name:null,p_level:null,p_category:null,
    p_display_all:null,p_is_active:false,p_expected_revision:0,
    p_request_id:'m126-anon-denied',p_hold_ms:0,
  },{anonymous:true});
  assert.ok([401,403,404].includes(denied.status),JSON.stringify(denied));
});

test('M-126 full UPDATE atomically changes all profile fields, gate and actor audit',async()=>{
  const revision=await gate(A);
  const before=(await student(A)).body[0];
  const res=await upd(A,revision,'m126-full-student-update',{
    code:'M126-A-NEW',name:'M126 Updated Student',level:'SD',
    category:'Independent',displayAll:true});
  assert.equal(res.status,200,JSON.stringify(res));
  assert.equal(res.body.success,true,JSON.stringify(res));
  assert.equal(res.body.actorId,ACTOR);
  assert.equal(res.body.action,'update');
  assert.equal(res.body.gateRevision,revision+1);
  const row=res.body.studentRecord;
  assert.equal(row.id,A);assert.equal(row.code,'M126-A-NEW');
  assert.equal(row.name,'M126 Updated Student');
  assert.equal(row.level,'SD');assert.equal(row.category,'Independent');
  assert.equal(row.displayAll,true);assert.equal(row.isActive,before.is_active);
  assert.equal((await student(A)).body[0].code,'M126-A-NEW');
  assert.equal(await gate(A),revision+1);
  const aud=(await audits()).body.filter(x=>x.request_id==='m126-full-student-update');
  assert.equal(aud.length,1);assert.equal(aud[0].actor_id,ACTOR);
  assert.equal(aud[0].before_state.code,before.code);
  assert.equal(aud[0].after_state.code,'M126-A-NEW');
  assert.equal(aud[0].gate_revision,revision+1);
});

test('M-126 refuses duplicate destination, ungranted category, wrong scope and malformed payload',async()=>{
  const rev=await gate(A);
  const cases=[
    [upd(A,rev,'m126-existing-code',{code:'M010-S2',category:'SD',level:'SD'}),'STUDENT_DUPLICATE'],
    [upd(A,rev,'m126-sma-grant',{code:'M126-A-SMA',category:'SMA',level:'SMA'}),'STAFF_CATEGORY_DENIED'],
    [upd(A,rev,'m126-invalid-null',{level:null}),'INVALID_INPUT'],
    [mutate(A,null,rev,'m126-null-action',{isActive:false}),'INVALID_INPUT'],
    [upd(A,rev,'m126-no-scope',{token:45}),'STAFF_SCOPE_DENIED'],
    [upd('20000000-0000-4000-8000-000000000125',0,'m126-wrong-id'),'STAFF_SCOPE_DENIED'],
  ];
  for(const [pending,expected] of cases){
    const r=await pending;
    assert.equal(r.status,200,JSON.stringify(r));
    assert.deepEqual(r.body,{success:false,code:expected});
  }
  assert.equal(await gate(A),rev);
  assert.equal((await student(A)).body[0].category,'Independent');
  assert.equal((await audits()).body.filter(x=>x.request_id.startsWith('m126-')).length,1);
});

test('M-126 STATUS uses same staff scope and student gate CAS, forbids no-op/stale revisions',async()=>{
  const initial=(await student(A)).body[0];
  const old=await gate(A);
  const disabled=await status(A,old,'m126-status-disable',!initial.is_active);
  assert.equal(disabled.status,200,JSON.stringify(disabled));
  assert.equal(disabled.body?.success,true,JSON.stringify(disabled));
  assert.equal(disabled.body?.action,'status');
  assert.equal(disabled.body?.gateRevision,old+1);
  assert.equal(disabled.body?.studentRecord?.isActive,!initial.is_active);
  assert.equal(disabled.body?.studentRecord?.code,'M126-A-NEW');
  const stale=await status(A,old,'m126-status-stale',initial.is_active);
  assert.deepEqual(stale.body,{success:false,code:'STALE_REVISION'});
  const noOp=await status(A,old+1,'m126-status-nochange',!initial.is_active);
  assert.deepEqual(noOp.body,{success:false,code:'NO_CHANGE'});
  const invalid=await mutate(A,'status',old+1,'m126-status-forged',{
    isActive:initial.is_active,name:'Forged'});
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_INPUT'});
  assert.equal(await gate(A),old+1);
  assert.equal((await audits()).body.filter(x=>x.action==='status').length,1);
});

test('M-126 stale concurrent UPDATE waits per-student gate while B status continues',async()=>{
  const revA=await gate(A),revB=await gate(B);
  const current=(await student(B)).body[0];
  let firstDone=false,secondDone=false,independentDone=false;
  const first=upd(A,revA,'m126-race-first',{
    code:'M126-RACE-WIN',name:'M126 Race Winner',
    category:'Independent',displayAll:true,hold:1300,
  }).then(r=>{firstDone=true;return r});
  // Actual SQL advisory lock is held after staff+epoch+gate and before sleep.
  let locked=false;
  for(let i=0;i<75;i++){
    const r=await rpc('m124_preinsert_lock_active');
    if(r.status===200&&r.body===true){locked=true;break}
    if(firstDone)break;
    await sleep(20);
  }
  assert.equal(locked,true,'M126_IDENTITY_LOCK_NOT_OBSERVED');
  const second=upd(A,revA,'m126-race-loser',{
    token:47,code:'M126-RACE-LOSE',name:'M126 Race Loser',
    category:'Independent',displayAll:true,
  }).then(r=>{secondDone=true;return r});
  const different=status(B,revB,'m126-independent-b-status',!current.is_active,{
    token:47,
  }).then(r=>{independentDone=true;return r});
  await sleep(220);
  assert.equal(firstDone,false,'M126_FIRST_RELEASED_TOO_EARLY');
  assert.equal(secondDone,false,'M126_RACING_WRITER_BYPASSED_GATE');
  assert.equal(independentDone,true,'M126_UNRELATED_STUDENT_WAS_GLOBAL_BLOCKED');
  const b=await different;
  assert.equal(b.status,200,JSON.stringify(b));assert.equal(b.body?.success,true);
  assert.equal(b.body.studentRecord.isActive,!current.is_active);
  const one=await first,two=await second;
  assert.equal(one.status,200,JSON.stringify(one));
  assert.equal(one.body?.success,true,JSON.stringify(one));
  assert.equal(two.status,200,JSON.stringify(two));
  assert.deepEqual(two.body,{success:false,code:'STALE_REVISION'});
  assert.equal((await student(A)).body[0].code,'M126-RACE-WIN');
  assert.equal(await gate(A),revA+1);
  assert.equal(await gate(B),revB+1);
});

test('M-126 colliding audit rolls back source and revision; M-125/123/122 sessions remain',async()=>{
  const before=(await student(B)).body[0],rev=await gate(B);
  // Force a real status transition so the transaction reaches audit INSERT.
  // An unchanged value returns NO_CHANGE before the intended 23505 collision.
  const failed=await status(B,rev,'m126-full-student-update',!before.is_active);
  assert.ok([400,409].includes(failed.status),JSON.stringify(failed));
  assert.equal(failed.body?.code,'23505',JSON.stringify(failed));
  assert.equal((await student(B)).body[0].is_active,before.is_active);
  assert.equal(await gate(B),rev);
  assert.equal((await audits()).body.filter(x=>x.request_id==='m126-full-student-update').length,1);
  const read=await rpc('m116_master_list_for_staff',{
    p_session_digest:digest(47),p_resource:'teacher',
  });
  assert.equal(read.status,200);assert.equal(read.body?.actorId,ACTOR);
  const bootstrap=await rpc('m121_master_bootstrap_for_staff',{
    p_session_digest:digest(47),
  });
  assert.equal(bootstrap.status,200);assert.equal(bootstrap.body?.actorId,ACTOR);
  const archives=await api('student_report_draft_archives?select=id');
  assert.equal(archives.status,200);
  assert.equal(archives.body.length,13);
  const aRow=(await student(A)).body[0];
  assert.equal(aRow.code,'M126-RACE-WIN');
});
