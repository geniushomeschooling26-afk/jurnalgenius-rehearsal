// M-111 canonical input + DB-atomic uniqueness, disposable Docker only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M111_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const token=unsigned+'.'+crypto.createHmac('sha256',secret)
  .update(unsigned).digest('base64url');
const T='10000000-0000-4000-8000-000000000071';
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
async function api(path,{method='GET',data,anonymous=false}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{...(!anonymous?{Authorization:'Bearer '+token}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})
  });
  const raw=await res.text();let body=null;
  try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:res.status,body};
}
const rpc=(name,data={},extra)=>api('rpc/'+name,{method:'POST',data,...extra});
async function rows(table,filter,fields){
  const r=await api(table+'?'+filter+'&select='+fields);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));return r.body;
}
async function one(table,filter,fields){
  const r=await rows(table,filter,fields);
  assert.equal(r.length,1,JSON.stringify(r));return r[0];
}
const epoch=async()=>Number((await one('m082_master_epoch','id=eq.1','revision')).revision);
const master=(table,id)=>one(table,'id=eq.'+id,'id,code,name,is_active');
const audit=id=>rows('m107_master_write_audits','request_id=eq.'+id,
  'actor_id,resource,master_id,affected_students,epoch_after');
const write=(resource,operation,id,code,name,expected,request)=>
  rpc('m108_guarded_master_write',{
    p_session_digest:'5'.repeat(64),p_resource:resource,p_operation:operation,
    p_master_id:id,p_code:code,p_name:name,p_active:null,
    p_expected_epoch:expected,p_request_id:request,p_hold_ms:0
  });
function unique(result){
  assert.ok([400,409].includes(result.status),JSON.stringify(result));
  assert.equal(result.body?.code,'23505',JSON.stringify(result));
}
const invalid=x=>assert.deepEqual(x.body,
  {success:false,code:'INVALID_INPUT'},JSON.stringify(x));
for(let i=0;i<75;i++){
  const p=await rpc('m111_master_contract_proof');
  if(p.status===200&&p.body?.uniqueIndexes===4)break;
  if(i===74)throw Error('M111_SCHEMA_CACHE_NOT_READY '+JSON.stringify(p));
  await new Promise(done=>setTimeout(done,100));
}

test('M-111 private owner, four functional indexes, and direct REST denied',async()=>{
  const proof=await rpc('m111_master_contract_proof');
  assert.equal(proof.status,200,JSON.stringify(proof));
  assert.deepEqual(proof.body,{
    owner:'m108_master_owner',isDefiner:true,
    teacherLowercase:true,teacherName3to80:true,subjectName2to100:true,
    uniqueIndexes:4,directTeacherUpdate:false,directSubjectUpdate:false,
    directEpochUpdate:false,ownerBypassRls:false
  });
  const anon=await rpc('m111_master_contract_proof',{}, {anonymous:true});
  assert.ok([401,403,404].includes(anon.status),'M111_ANON_PROOF '+JSON.stringify(anon));
  for(const table of ['teachers','subjects']){
    const resp=await api(table,{method:'POST',data:{
      code:'m111-bypass-test',name:'M111 Forbidden Create'
    }});
    assert.ok([401,403,404].includes(resp.status),'M111_DIRECT_REST_BYPASS '+JSON.stringify(resp));
  }
});

test('M-111 teacher lowercase create, casefold name and legacy code collisions roll back',async()=>{
  let expected=await epoch();
  const ok=await write('teacher','create',null,'m111-guru-satu',
    'M111 Guru Percobaan',expected,'m111-teacher-create');
  assert.equal(ok.status,200,JSON.stringify(ok));
  assert.equal(ok.body?.success,true,JSON.stringify(ok));
  assert.equal(ok.body.actorId,ACTOR);
  assert.equal((await master('teachers',ok.body.masterId)).code,'m111-guru-satu');
  assert.equal((await audit('m111-teacher-create')).length,1);
  assert.equal(await epoch(),++expected);
  unique(await write('teacher','create',null,'m111-guru-dua',
    'm111 GURU PERCOBAAN',expected,'m111-name-case-collision'));
  unique(await write('teacher','create',null,'m111-legacy-teach',
    'M111 Guru Bentrok Kode',expected,'m111-code-case-collision'));
  assert.equal(await epoch(),expected,'M111_CASE_COLLISION_LEFT_EPOCH');
  assert.equal((await audit('m111-name-case-collision')).length,0);
  assert.equal((await audit('m111-code-case-collision')).length,0);
});

test('M-111 teacher 3-80 and subject 2-100 input contract and unique subject code',async()=>{
  let expected=await epoch();
  invalid(await write('teacher','create',null,'M111-UPPER','M111 Wrong',
    expected,'m111-reject-uppercase'));
  invalid(await write('teacher','create',null,'m111-short','AB',
    expected,'m111-reject-short'));
  invalid(await write('teacher','create',null,'m111-long','X'.repeat(81),
    expected,'m111-reject-long'));
  invalid(await write('subject','create',null,'m111-long-sub','Y'.repeat(101),
    expected,'m111-reject-subject-long'));
  assert.equal(await epoch(),expected);
  const subject=await write('subject','create',null,'m111-mp','MP',
    expected,'m111-two-letter-subject');
  assert.equal(subject.status,200,JSON.stringify(subject));
  assert.equal(subject.body?.success,true,JSON.stringify(subject));
  assert.equal((await master('subjects',subject.body.masterId)).name,'MP');
  assert.equal(await epoch(),++expected);
  unique(await write('subject','create',null,'m111-legacy-subject',
    'Mapel Legacy Bentrok',expected,'m111-subject-code-collision'));
  assert.equal(await epoch(),expected);
  assert.equal((await audit('m111-subject-code-collision')).length,0);
});

test('M-111 canonical rename retains shared fanout and audit collision rollback',async()=>{
  const beforeEpoch=await epoch(),before=await master('teachers',T);
  const ok=await write('teacher','update',T,'m111-guru-lintas',
    'M111 Guru Lintas Siswa',beforeEpoch,'m111-teacher-fanout');
  assert.equal(ok.status,200,JSON.stringify(ok));
  assert.equal(ok.body?.success,true,JSON.stringify(ok));
  assert.ok(ok.body.affectedStudents.includes(A));
  assert.ok(ok.body.affectedStudents.includes(B));
  assert.equal(await epoch(),beforeEpoch+1);
  const newRow=await master('teachers',T);
  assert.notDeepEqual(newRow,before);
  assert.equal(newRow.code,'m111-guru-lintas');
  assert.equal((await audit('m111-teacher-fanout')).length,1);
  unique(await write('teacher','update',T,'m111-rollback',
    'M111 Audit Failed',beforeEpoch+1,'m111-teacher-fanout'));
  assert.deepEqual(await master('teachers',T),newRow);
  assert.equal(await epoch(),beforeEpoch+1,'M111_AUDIT_ROLLBACK_LEFT_EPOCH');
});
