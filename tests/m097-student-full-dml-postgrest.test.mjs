// M-097: test-only student INSERT/UPDATE/DELETE direct REST privileges.
// Must run LAST, after M-096. Never access actual school Supabase.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M097_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const token=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');

const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const neverInserted='20000000-0000-4000-8000-000000000097';
const sessionG='9'.repeat(64);
const actor='47000000-0000-4000-8000-000000000001';

async function api(path,{method='GET',data,anonymous=false}={}){
  const result=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+token}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:result.status,body:await result.json().catch(()=>null)};
}
const rpc=(name,data={},opts)=>api('rpc/'+name,{method:'POST',data,...opts});
const getStudent=async id=>{
  const result=await api('students?id=eq.'+id+'&select=id,name,code');
  assert.equal(result.status,200,JSON.stringify(result));
  assert.ok(Array.isArray(result.body));
  return result.body;
};
const gate=async id=>{
  const r=await api('m059_student_write_gates?student_id=eq.'+id+
    '&select=revision');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.length,1);
  return r.body[0].revision;
};
const audit=async id=>{
  const r=await api('m096_student_write_audits?request_id=eq.'+id+
    '&select=request_id,actor_id,student_id,previous_name,new_name');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
};
const rename=(name,requestId)=>rpc('m096_guarded_student_rename',{
  p_session_digest:sessionG,p_student_id:A,
  p_new_name:name,p_request_id:requestId,
});
let beforeName=null,afterName=null,revision=null;

test('M-097 direct service_role REST POST, PATCH and DELETE students all deny without mutation',async()=>{
  const rowsA=await getStudent(A),rowsB=await getStudent(B);
  assert.equal(rowsA.length,1);
  assert.equal(rowsB.length,1);
  beforeName=rowsA[0].name;
  assert.equal(beforeName,'M096_AUTHORIZED',
    'M097_REQUIRES_SUCCESSFUL_M096_WRITER');
  assert.deepEqual(await getStudent(neverInserted),[]);
  const attempts=[
    ['POST','students',{
      id:neverInserted,code:'M097_NEW',name:'M097_DIRECT_INSERT',
      level:'SD',category:'Synthetic',
    }],
    ['PATCH','students?id=eq.'+A,{name:'M097_DIRECT_PATCH'}],
    ['DELETE','students?id=eq.'+B,null],
  ];
  for(const [method,path,data] of attempts){
    const denied=await api(path,{method,data});
    assert.ok([401,403].includes(denied.status),
      'M097_DIRECT_'+method+'_ALLOWED '+JSON.stringify(denied));
    assert.equal(denied.body?.code,'42501',
      'M097_EXPECTED_POSTGRES_INSUFFICIENT_PRIVILEGE '+JSON.stringify(denied));
  }
  assert.deepEqual(await getStudent(neverInserted),[]);
  assert.equal((await getStudent(A))[0].name,beforeName);
  assert.equal((await getStudent(B))[0].name,rowsB[0].name);
});

test('M-097 scoped M-096 UPDATE RPC still commits actor audit and gate after direct DML revoked',async()=>{
  assert.ok(beforeName,'M097_PRECONDITION_MISSING');
  const req='m097-scope-rename';
  assert.equal((await audit(req)).length,0);
  const start=await gate(A);
  const saved=await rename('M096_DML_ALLOWED',req);
  assert.equal(saved.status,200,JSON.stringify(saved));
  assert.equal(saved.body.success,true,JSON.stringify(saved));
  assert.equal(saved.body.previousName,beforeName);
  assert.equal(saved.body.name,'M096_DML_ALLOWED');
  assert.equal(saved.body.studentId,A);
  assert.equal(saved.body.gateRevision,start+1);
  afterName='M096_DML_ALLOWED';
  revision=await gate(A);
  assert.equal(revision,start+1);
  assert.equal((await getStudent(A))[0].name,afterName);
  const events=await audit(req);
  assert.equal(events.length,1);
  assert.equal(events[0].actor_id,actor);
  assert.equal(events[0].student_id,A);
  assert.equal(events[0].previous_name,beforeName);
  assert.equal(events[0].new_name,afterName);
  assert.equal((await audit('m096-first-rename')).length,1);
});

test('M-097 duplicate audit rollback still works without direct student DML privilege',async()=>{
  assert.ok(afterName,'M097_PRECONDITION_WRITER_MISSING');
  const duplicate=await rename('M096_DML_ROLLBACK','m097-scope-rename');
  assert.ok([400,409].includes(duplicate.status),
    'M097_DUPLICATE_AUDIT_NOT_FAILED '+JSON.stringify(duplicate));
  assert.equal(duplicate.body?.code,'23505',
    'M097_EXPECTED_AUDIT_UNIQUE_23505 '+JSON.stringify(duplicate));
  assert.equal((await getStudent(A))[0].name,afterName,
    'M097_AUDIT_FAILURE_LEFT_STUDENT_UPDATE');
  assert.equal(await gate(A),revision,
    'M097_AUDIT_FAILURE_LEFT_GATE_REVISION');
  assert.equal((await audit('m097-scope-rename')).length,1);
  const anonymous=await api('students?id=eq.'+A+'&select=name',{
    anonymous:true,
  });
  assert.ok([401,403].includes(anonymous.status),
    'M097_ANONYMOUS_STUDENT_READ_ALLOWED '+JSON.stringify(anonymous));
});
