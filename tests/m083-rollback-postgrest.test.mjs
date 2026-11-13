// M-083: atomic rollback, controlled failure injection, Docker-internal only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M083_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const issued=Math.floor(Date.now()/1000);
const message=enc({alg:'HS256',typ:'JWT'})+'.'+enc({
  role:'service_role',iat:issued,exp:issued+1800,
});
const jwt=message+'.'+crypto.createHmac('sha256',secret)
  .update(message).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const missingTeacher='10000000-0000-4000-8000-000000000099';
async function request(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
async function row(path){
  const result=await request(path);
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body.length,1,JSON.stringify(result));
  return result.body[0];
}
const rpc=(name,data)=>request('rpc/'+name,{method:'POST',data});
const studentPath='students?id=eq.'+student+'&select=name';
const gatePath='m059_student_write_gates?student_id=eq.'+student+
  '&select=revision';
const epochPath='m082_master_epoch?select=revision';
const auditPath='m083_test_audit?student_id=eq.'+student+
  '&select=event_tag,new_name';

test('M-083 injected failure rolls back student, gate revision and audit together',async()=>{
  const oldName=(await row(studentPath)).name;
  const oldRevision=(await row(gatePath)).revision;
  const oldEpoch=(await row(epochPath)).revision;
  const before=await request(auditPath);
  assert.equal(before.status,200,JSON.stringify(before));
  assert.deepEqual(before.body,[]);

  const failed=await rpc('m083_student_change_with_audit',{
    p_student_id:student,p_new_name:'M083_WILL_ROLLBACK',p_abort:true,
  });
  assert.ok(failed.status>=400&&failed.status<500,JSON.stringify(failed));
  assert.match(JSON.stringify(failed.body),/M083_INJECTED_FAILURE/);
  assert.equal((await row(studentPath)).name,oldName,
    'M083_STUDENT_NAME_PARTIALLY_COMMITTED');
  assert.equal((await row(gatePath)).revision,oldRevision,
    'M083_GATE_REVISION_PARTIALLY_COMMITTED');
  assert.equal((await row(epochPath)).revision,oldEpoch);
  const after=await request(auditPath);
  assert.equal(after.status,200,JSON.stringify(after));
  assert.deepEqual(after.body,[],'M083_AUDIT_EVENT_PARTIALLY_COMMITTED');

  const committed=await rpc('m083_student_change_with_audit',{
    p_student_id:student,p_new_name:'M083_COMMITTED',p_abort:false,
  });
  assert.equal(committed.status,200,JSON.stringify(committed));
  assert.equal(committed.body.success,true);
  assert.equal(committed.body.revision,oldRevision+1);
  assert.equal(committed.body.epoch,oldEpoch);
  assert.equal((await row(studentPath)).name,'M083_COMMITTED');
  assert.equal((await row(gatePath)).revision,oldRevision+1);
  assert.equal((await row(epochPath)).revision,oldEpoch);
  const saved=await request(auditPath);
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.deepEqual(saved.body,[{
    event_tag:'M083_TEST_WRITE',new_name:'M083_COMMITTED',
  }]);
});

test('M-083 missing teacher rolls back epoch increment from M-082 writer',async()=>{
  const initial=(await row(epochPath)).revision;
  const failed=await rpc('m082_rename_teacher',{
    p_teacher_id:missingTeacher,p_new_name:'M082_MISSING_TEACHER',
  });
  assert.ok(failed.status>=400&&failed.status<500,JSON.stringify(failed));
  assert.match(JSON.stringify(failed.body),/M082_TEACHER_NOT_FOUND/);
  assert.equal((await row(epochPath)).revision,initial,
    'M083_MASTER_EPOCH_INCREMENT_PARTIALLY_COMMITTED');
});

test('M-083 private audit and rollback helper cannot be called anonymously',async()=>{
  for(const path of [
    'm083_test_audit?select=event_tag',
    'rpc/m083_student_change_with_audit',
  ]){
    const isRpc=path.startsWith('rpc/');
    const response=await request(path,{
      anonymous:true,method:isRpc?'POST':'GET',
      data:isRpc?{}:undefined,
    });
    assert.ok([401,403,404].includes(response.status),
      'M083_ANON_ACCESS_ALLOWED '+path+' HTTP '+response.status);
  }
});
