// M-107: internal disposable Docker master-epoch / staff / audit proof.
// This runs LAST after M-105. No deployed database or route is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M107_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const T='10000000-0000-4000-8000-000000000071';
const S='11000000-0000-4000-8000-000000000071';
const ACTOR='47000000-0000-4000-8000-000000000001';
const session='9'.repeat(64);
const D='20000000-0000-4000-8000-000000000074';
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
  const raw=await response.text();
  let body=null;try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:response.status,body};
}
const rpc=(name,data,opts)=>api('rpc/'+name,{method:'POST',data,...opts});
async function rows(table,filter,select){
  const result=await api(table+'?'+filter+'&select='+select);
  assert.equal(result.status,200,JSON.stringify(result));
  assert.ok(Array.isArray(result.body),JSON.stringify(result));
  return result.body;
}
async function one(table,filter,select){
  const r=await rows(table,filter,select);
  assert.equal(r.length,1,JSON.stringify({table,filter,r}));
  return r[0];
}
const epoch=async()=>Number((await one('m082_master_epoch','id=eq.1','revision')).revision);
const master=async(table,id)=>one(table,'id=eq.'+id,'id,code,name,is_active');
const audit=async id=>rows('m107_master_write_audits','request_id=eq.'+id,
  'actor_id,resource,operation,master_id,affected_students,affected_months,epoch_after');
const write=(resource,operation,id,code,name,active,expected,request,auth=session,hold=0)=>
  rpc('m107_guarded_master_write',{
    p_session_digest:auth,p_resource:resource,p_operation:operation,
    p_master_id:id,p_code:code,p_name:name,p_active:active,
    p_expected_epoch:expected,p_request_id:request,p_hold_ms:hold
  });
const readEpoch=(digest=session,pupil=A,seconds=5)=>rpc(
  'm107_guarded_epoch_read_hold',{
    p_session_digest:digest,p_student_id:pupil,p_teacher_id:T,
    p_hold_seconds:seconds
  });
const deny=r=>assert.ok([401,403,404].includes(r.status),
  'M107_MASTER_BYPASS '+JSON.stringify(r));
let teacherBefore,teacherAfter,teacherSuccessId;

for(let i=0;i<75;i++){
  const x=await rpc('m082_rename_teacher',{
    p_teacher_id:T,p_new_name:'M082_SHOULD_BE_REVOKED'
  });
  if([401,403,404].includes(x.status))break;
  if(i===74)throw Error('M107_SCHEMA_CACHE_NOT_READY '+JSON.stringify(x));
  await sleep(100);
}

test('M-107 direct teacher/subject DML, epoch UPDATE and old master RPC denied',async()=>{
  for(const [table,id] of [['teachers',T],['subjects',S]]){
    const old=await master(table,id);
    deny(await api(table,{method:'POST',data:{
      code:table==='teachers'?'M107-DIRECT':'m107-direct',
      name:'M107 Direct Forbidden'
    }}));
    deny(await api(table+'?id=eq.'+id,{
      method:'PATCH',data:{name:'M107 direct forbidden'}
    }));
    deny(await api(table+'?id=eq.'+id,{method:'DELETE'}));
    assert.deepEqual(await master(table,id),old);
  }
  deny(await api('m082_master_epoch?id=eq.1',{
    method:'PATCH',data:{revision:999999}
  }));
  deny(await rpc('m082_rename_teacher',{
    p_teacher_id:T,p_new_name:'M082_SHOULD_BE_REVOKED'
  }));
  deny(await rpc('m082_read_hold',{
    p_student_id:A,p_teacher_id:T,p_hold_seconds:1
  }));
  deny(await api('m107_master_global_grants?select=staff_id'));
  deny(await api('m107_master_global_grants',{
    method:'POST',data:{staff_id:ACTOR,resource:'teacher',grant_kind:'manage'}
  }));
  deny(await api('m107_master_write_audits',{
    method:'POST',data:{request_id:'m107-forge-audit'}
  }));
});

test('M-107 rejects auditor, stale session, invalid input and epoch conflict',async()=>{
  const old=await epoch();
  const t=await master('teachers',T);
  for(const [auth,request] of [
    ['b'.repeat(64),'m107-auditor-denied'],
    ['a'.repeat(64),'m107-revoked-denied']
  ]){
    const x=await write('teacher','update',T,t.code,'M107 Forbidden',
      null,old,request,auth);
    assert.deepEqual(x.body,{success:false,code:'STAFF_MASTER_DENIED'});
  }
  const invalid=await write('teacher','create',T,'M107-WRONG',
    'M107 Wrong',null,old,'m107-invalid-create');
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_INPUT'});
  const stale=await write('teacher','update',T,t.code,'M107 Stale',
    null,old+5,'m107-stale-epoch');
  assert.deepEqual(stale.body,{success:false,code:'VERSION_CONFLICT'});
  assert.equal(await epoch(),old);
  assert.deepEqual(await master('teachers',T),t);
  assert.equal((await audit('m107-stale-epoch')).length,0);
  assert.deepEqual((await readEpoch('b'.repeat(64),A,1)).body,
    {success:false,code:'STAFF_SCOPE_DENIED'});
  assert.deepEqual((await readEpoch(session,D,1)).body,
    {success:false,code:'STAFF_SCOPE_DENIED'});
  assert.deepEqual((await readEpoch(session,A,0)).body,
    {success:false,code:'INVALID_INPUT'});
  deny(await rpc('m107_guarded_epoch_read_hold',{
    p_session_digest:session,p_student_id:A,p_teacher_id:T,p_hold_seconds:1
  },{anonymous:true}));
});

test('M-107 teacher rename captures all referencing pupils and months in atomic actor audit',async()=>{
  teacherBefore=await master('teachers',T);
  const before=await epoch();
  teacherSuccessId='m107-teacher-fanout';
  const changed=await write('teacher','update',T,teacherBefore.code,
    'M107 Guru Lintas Siswa',null,before,teacherSuccessId);
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body?.success,true,JSON.stringify(changed));
  assert.equal(changed.body.actorId,ACTOR);
  assert.equal(changed.body.masterEpoch,before+1);
  assert.ok(changed.body.affectedStudents.includes(A));
  assert.ok(changed.body.affectedStudents.includes(B),
    'M107_CROSS_STUDENT_FANOUT_MISSING');
  assert.ok(changed.body.affectedMonths.includes('2026-10-01'),
    'M107_CROSS_MONTH_FANOUT_MISSING');
  teacherAfter=await master('teachers',T);
  assert.equal(teacherAfter.name,'M107 Guru Lintas Siswa');
  const event=await audit(teacherSuccessId);
  assert.equal(event.length,1);
  assert.equal(event[0].actor_id,ACTOR);
  assert.deepEqual(event[0].affected_students,changed.body.affectedStudents);
  assert.deepEqual(event[0].affected_months,changed.body.affectedMonths);
  assert.equal(event[0].epoch_after,before+1);
});

test('M-107 subject rename/status and pre-insert master create use epoch CAS',async()=>{
  let expected=await epoch();
  const updated=await write('subject','update',S,'m107-matematika',
    'M107 Matematika Bersama',null,expected,'m107-subject-rename');
  assert.equal(updated.body?.success,true,JSON.stringify(updated));
  assert.ok(updated.body.affectedStudents.includes(A));
  assert.ok(updated.body.affectedStudents.includes(B));
  assert.equal(await epoch(),++expected);
  const off=await write('subject','status',S,null,null,false,
    expected,'m107-subject-off');
  assert.equal(off.body?.success,true,JSON.stringify(off));
  assert.equal((await master('subjects',S)).is_active,false);
  assert.equal(await epoch(),++expected);
  const on=await write('subject','status',S,null,null,true,
    expected,'m107-subject-on');
  assert.equal(on.body?.success,true,JSON.stringify(on));
  assert.equal((await master('subjects',S)).is_active,true);
  assert.equal(await epoch(),++expected);
  const newTeacher=await write('teacher','create',null,'M107-NEW-TEACH',
    'M107 Guru Baru',null,expected,'m107-create-teacher');
  assert.equal(newTeacher.body?.success,true,JSON.stringify(newTeacher));
  assert.deepEqual(newTeacher.body.affectedStudents,[]);
  assert.equal((await master('teachers',newTeacher.body.masterId)).name,
    'M107 Guru Baru');
  assert.equal(await epoch(),++expected);
  const newSubject=await write('subject','create',null,'m107-new-mapel',
    'M107 Mapel Baru',null,expected,'m107-create-subject');
  assert.equal(newSubject.body?.success,true,JSON.stringify(newSubject));
  assert.equal((await master('subjects',newSubject.body.masterId)).name,
    'M107 Mapel Baru');
  assert.equal(await epoch(),++expected);
  const duplicate=await write('subject','create',null,'m107-new-mapel',
    'M107 Duplikasi',null,expected,'m107-duplicate-subject-code');
  assert.ok([400,409].includes(duplicate.status),JSON.stringify(duplicate));
  assert.equal(duplicate.body?.code,'23505');
  assert.equal(await epoch(),expected,
    'M107_CREATE_UNIQUE_FAILURE_LEFT_EPOCH');
  assert.equal((await audit('m107-duplicate-subject-code')).length,0);
});

test('M-107 colliding audit request rolls back source label and global epoch',async()=>{
  assert.ok(teacherSuccessId&&teacherAfter);
  const expected=await epoch();
  const wrong=await write('teacher','update',T,teacherAfter.code,
    'M107 Rollback Must Not Save',null,expected,teacherSuccessId);
  assert.ok([400,409].includes(wrong.status),
    'M107_AUDIT_COLLISION_NOT_REJECTED '+JSON.stringify(wrong));
  assert.equal(wrong.body?.code,'23505',
    'M107_EXPECTED_23505 '+JSON.stringify(wrong));
  assert.deepEqual(await master('teachers',T),teacherAfter,
    'M107_FAILED_AUDIT_CHANGED_TEACHER');
  assert.equal(await epoch(),expected,'M107_FAILED_AUDIT_LEFT_EPOCH');
  assert.equal((await audit(teacherSuccessId)).length,1);
});

test('M-107 scoped epoch reader blocks master writer until snapshot finishes',async()=>{
  const old=await epoch();
  const before=await master('teachers',T);
  // Never restore service_role UPDATE just to make FOR SHARE work.
  let readerFinished=false,readerResponse=null;
  const reader=readEpoch(session,A,5).then(x=>{
    readerFinished=true;readerResponse=x;return x;
  });
  let active=false;
  for(let i=0;i<85;i++){
    const x=await rpc('m082_epoch_reader_active',{});
    assert.equal(x.status,200,JSON.stringify(x));
    if(x.body===true){active=true;break;}
    if(readerFinished)break;
    await sleep(50);
  }
  assert.ok(active,'M107_SHARED_EPOCH_READER_NOT_ACTIVE '+JSON.stringify(readerResponse));
  let done=false;
  const writer=write('teacher','status',T,null,null,before.is_active,old,
    'm107-epoch-reader-lock').then(x=>{done=true;return x;});
  await sleep(300);
  assert.equal(done,false,'M107_MASTER_WRITER_BYPASSED_EPOCH_READER');
  const readDone=await reader;
  assert.equal(readDone.status,200,JSON.stringify(readDone));
  assert.equal(readDone.body?.success,true,JSON.stringify(readDone));
  assert.equal(readDone.body.epoch,old);
  assert.equal(readDone.body.teacherName,before.name,
    'M107_READER_SAW_IN_FLIGHT_MASTER_MUTATION');
  assert.equal(readDone.body.actorId,ACTOR);
  const wrote=await writer;
  assert.equal(wrote.status,200,JSON.stringify(wrote));
  assert.equal(wrote.body?.success,true,JSON.stringify(wrote));
  assert.equal(await epoch(),old+1);
});
