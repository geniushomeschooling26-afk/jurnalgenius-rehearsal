// M-136 disposable-only actual DB trigger, guarded RPCs, race and rollback.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M136_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000),signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const digest=staffSessionDigestFromRequest({headers:{cookie:'__Host-jg_staff_session='+Buffer.alloc(32,46).toString('base64url')}});
async function api(path,{method='GET',data,auth=jwt}={}){
  const r=await fetch(base+'/'+path,{method,signal:AbortSignal.timeout(22000),redirect:'error',
    headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const raw=await r.text();let body=null;try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:r.status,body};
}
const rpc=(name,data={},opts={})=>api('rpc/'+name,{method:'POST',data,...opts});
async function read(path){const r=await api(path);assert.equal(r.status,200,JSON.stringify(r));return r.body;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function snapshot(){
  return {
    students:await read('students?select=id,code,name,level,category,display_all,is_active,updated_at&order=id'),
    gates:await read('m059_student_write_gates?select=student_id,revision,updated_at&order=student_id'),
    createAudits:await read('m124_student_create_audits?select=request_id,actor_id,student_id&order=request_id'),
    mutationAudits:await read('m126_student_mutation_audits?select=request_id,actor_id,student_id&order=request_id'),
    archives:await read('student_report_draft_archives?select=id&order=id'),
  };
}
async function current(){const row=(await read('students?id=eq.'+A+'&select=is_active,code,name,level,category,display_all'))[0];
  const revision=(await read('m059_student_write_gates?student_id=eq.'+A+'&select=revision'))[0].revision;
  return {...row,revision};}
function createPayload(code='M136-BLOCKED'){
  return {p_session_digest:digest,p_code:code,p_name:'M136 Synthetic Student',p_level:'SD',p_category:'SD',
    p_display_all:false,p_request_id:'m136-'+code,p_hold_ms:0};
}
function mutationPayload(row,action,id){
  const update=action==='update';
  return {p_session_digest:digest,p_student_id:A,p_action:action,
    p_code:update?row.code:null,p_name:update?'M136 Synthetic Updated':null,p_level:update?row.level:null,
    p_category:update?row.category:null,p_display_all:update?row.display_all:null,
    p_is_active:update?null:!row.is_active,p_expected_revision:row.revision,p_request_id:id,p_hold_ms:0};
}
function denied(r){assert.ok(r.status>=400,JSON.stringify(r));assert.equal(r.body?.code,'55000',JSON.stringify(r));}
async function setGate(value){const r=await rpc('m136_test_set_barrier',{p_open:value});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body,value);}
for(let i=0;i<100;i++){
  const r=await rpc('m136_test_gate_lock_active');
  if(r.status===200)break;
  if(i===99)throw Error('M136_SCHEMA_NOT_READY '+JSON.stringify(r));await sleep(100);
}
test('M-136 initial closed DB gate denies actual create, update, status and legacy raw DML with zero source/audit change',async()=>{
  const before=await snapshot(),row=await current();
  denied(await rpc('m125_student_create_with_row',createPayload()));
  denied(await rpc('m124_guarded_student_create',createPayload('M136-BLOCKED-DIRECT')));
  for(const action of ['update','status'])
    denied(await rpc('m126_guarded_student_mutate',mutationPayload(row,action,'m136-closed-'+action)));
  for(const [method,path,data] of [['POST','students',{code:'M136-RAW'}],['PATCH','students?id=eq.'+A,{name:'Raw'}],['DELETE','students?id=eq.'+A,undefined]]){
    const r=await api(path,{method,data});assert.ok([401,403].includes(r.status),JSON.stringify(r));
  }
  assert.deepEqual(await snapshot(),before);
});
test('M-136 explicit test operator opens guarded writes only, closes again; student/gate/audit stay consistent',async()=>{
  const before=await snapshot();await setGate(true);
  const c=await rpc('m125_student_create_with_row',createPayload('M136-OPEN'));
  assert.equal(c.status,200,JSON.stringify(c));assert.equal(c.body.success,true);
  const row=await current(),m=await rpc('m126_guarded_student_mutate',mutationPayload(row,'status','m136-open-status'));
  assert.equal(m.status,200,JSON.stringify(m));assert.equal(m.body.success,true);
  assert.equal(m.body.gateRevision,row.revision+1);
  const after=await snapshot();
  assert.equal(after.students.length,before.students.length+1);assert.equal(after.gates.length,before.gates.length+1);
  assert.equal(after.createAudits.length,before.createAudits.length+1);assert.equal(after.mutationAudits.length,before.mutationAudits.length+1);
  assert.deepEqual(after.archives,before.archives);
  await setGate(false);
  denied(await rpc('m126_guarded_student_mutate',mutationPayload(await current(),'status','m136-closed-again')));
  assert.deepEqual(await snapshot(),after);
});
test('M-136 deny-first close waits for actual in-flight source write; new write after close rolls back',async()=>{
  await setGate(true);const row=await current();let heldDone=false,closeDone=false;
  const held=rpc('m136_test_hold_status',{p_session_digest:digest,p_revision:row.revision,p_active:!row.is_active})
    .then(r=>{heldDone=true;return r;});
  let found=false;
  for(let i=0;i<250;i++){
    const r=await rpc('m136_test_gate_lock_active');assert.equal(r.status,200,JSON.stringify(r));
    if(r.body===true){found=true;break;}
    if(heldDone)break;await sleep(20);
  }
  assert.ok(found&&!heldDone,'M136_WRITE_LOCK_NOT_OBSERVED');
  const close=rpc('m136_test_set_barrier',{p_open:false}).then(r=>{closeDone=true;return r;});
  await sleep(150);assert.equal(closeDone,false,'M136_CLOSE_BYPASSED_ACTIVE_TRANSACTION');
  const written=await held;assert.equal(written.status,200,JSON.stringify(written));assert.equal(written.body.success,true);
  const closed=await close;assert.equal(closed.status,200,JSON.stringify(closed));assert.equal(closed.body,false);
  const before=await snapshot();assert.equal((await current()).revision,row.revision+1);
  denied(await rpc('m126_guarded_student_mutate',mutationPayload(await current(),'status','m136-after-drain')));
  denied(await rpc('m125_student_create_with_row',createPayload('M136-AFTER-DRAIN')));
  assert.deepEqual(await snapshot(),before);assert.equal(before.archives.length,13);
  const anon=await rpc('m136_test_set_barrier',{p_open:true},{auth:null});
  assert.ok([401,403,404].includes(anon.status),JSON.stringify(anon));
});
