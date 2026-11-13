// M-082: disposable Docker-only PostgREST experiment; NOT an archive handler.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
   process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
   process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M082_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const issued=Math.floor(Date.now()/1000);
const jwtRaw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:issued,exp:issued+1800});
const jwt=jwtRaw+'.'+crypto.createHmac('sha256',secret).update(jwtRaw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const TEACHER='10000000-0000-4000-8000-000000000071';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function req(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
const rpc=(name,data={})=>req('rpc/'+name,{method:'POST',data});
async function one(path){
  const r=await req(path);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1,JSON.stringify(r));
  return r.body[0];
}
async function observeHeldEpoch(){
  for(let i=0;i<65;i++){
    const check=await rpc('m082_epoch_reader_active');
    assert.equal(check.status,200,JSON.stringify(check));
    if(check.body===true)return;
    await sleep(50);
  }
  throw Error('M082_EPOCH_READER_NOT_OBSERVED');
}

test('M-082 scoped master epoch holds teacher rename, student B remains writable',async()=>{
  const beforeA=(await one('students?id=eq.'+A+'&select=name')).name;
  const beforeTeacher=(await one('teachers?id=eq.'+TEACHER+'&select=name')).name;
  const reader=rpc('m082_read_hold',{
    p_student_id:A,p_teacher_id:TEACHER,p_hold_seconds:4,
  });
  await observeHeldEpoch();

  let aDone=false;
  const waitingA=rpc('m082_rename_student',{
    p_student_id:A,p_new_name:'M082_A_COORDINATED',
  }).then(x=>{aDone=true;return x;});

  // An independent student must not wait behind A's row-level gate.
  const otherB=await rpc('m082_rename_student',{
    p_student_id:B,p_new_name:'M082_B_COORDINATED',
  });
  assert.equal(otherB.status,200,JSON.stringify(otherB));
  assert.equal(otherB.body.success,true,JSON.stringify(otherB));
  assert.equal(aDone,false,'M082_A_COOPERATIVE_WRITER_NOT_BLOCKED');

  let masterDone=false;
  const master=rpc('m082_rename_teacher',{
    p_teacher_id:TEACHER,p_new_name:'M082_TEACHER_COORDINATED',
  }).then(x=>{masterDone=true;return x;});
  await sleep(200);
  assert.equal(masterDone,false,'M082_MASTER_RENAME_BYPASSED_EPOCH');
  assert.equal(aDone,false,'M082_A_WRITER_BYPASSED_GATE');

  const original=await reader;
  assert.equal(original.status,200,JSON.stringify(original));
  assert.equal(original.body.success,true);
  assert.equal(original.body.studentName,beforeA);
  assert.equal(original.body.teacherName,beforeTeacher);
  assert.equal(original.body.epoch,0);

  const [changedA,changedMaster]=await Promise.all([waitingA,master]);
  assert.equal(changedA.status,200,JSON.stringify(changedA));
  assert.equal(changedA.body.success,true,JSON.stringify(changedA));
  assert.equal(changedMaster.status,200,JSON.stringify(changedMaster));
  assert.equal(changedMaster.body.success,true,JSON.stringify(changedMaster));
  assert.equal(changedMaster.body.epoch,1);

  assert.equal((await one('students?id=eq.'+A+'&select=name')).name,
    'M082_A_COORDINATED');
  assert.equal((await one('students?id=eq.'+B+'&select=name')).name,
    'M082_B_COORDINATED');
  assert.equal((await one('teachers?id=eq.'+TEACHER+'&select=name')).name,
    'M082_TEACHER_COORDINATED');
  assert.equal((await one('m082_master_epoch?select=revision')).revision,1);
});

test('M-082 uncoordinated direct teacher PATCH still bypasses epoch as negative control',async()=>{
  const prior=(await one('teachers?id=eq.'+TEACHER+'&select=name')).name;
  const reader=rpc('m082_read_hold',{
    p_student_id:A,p_teacher_id:TEACHER,p_hold_seconds:4,
  });
  await observeHeldEpoch();

  const bypass=await req('teachers?id=eq.'+TEACHER,{
    method:'PATCH',data:{name:'M082_MASTER_BYPASS'},
  });
  assert.equal(bypass.status,204,JSON.stringify(bypass));
  const after=(await one('teachers?id=eq.'+TEACHER+'&select=name')).name;
  assert.equal(after,'M082_MASTER_BYPASS',
    'M082 direct REST writer must demonstrably bypass master epoch');
  const result=await reader;
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body.teacherName,prior);
  assert.equal((await one('m082_master_epoch?select=revision')).revision,1,
    'M082 direct write bypasses the revision counter');
});

test('M-082 anon cannot query private epoch or use scoped test RPCs',async()=>{
  const checks=[
    ['m082_master_epoch?select=revision','GET'],
    ['rpc/m082_read_hold','POST'],
    ['rpc/m082_rename_teacher','POST'],
    ['rpc/m082_rename_student','POST'],
    ['rpc/m082_epoch_reader_active','POST'],
  ];
  for(const [path,method] of checks){
    const r=await req(path,{method,data:method==='POST'?{}:undefined,
      anonymous:true});
    assert.ok([401,403,404].includes(r.status),
      'M082_ANON_SCOPED_ACCESS_ALLOWED '+path+' HTTP '+r.status);
  }
});
