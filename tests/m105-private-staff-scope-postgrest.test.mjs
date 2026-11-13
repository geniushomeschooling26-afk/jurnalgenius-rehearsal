// M-105: disposable Docker HTTP proof of private staff session and scope.
// Must run AFTER M-104. No real login, deployed endpoint or school database.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M105_INTERNAL_DOCKER_ONLY');
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret)
  .update(raw).digest('base64url');
const admin='47000000-0000-4000-8000-000000000001';
const A='20000000-0000-4000-8000-000000000071';
const C='20000000-0000-4000-8000-000000000073';
const D='20000000-0000-4000-8000-000000000074';
const TEACHER='10000000-0000-4000-8000-000000000071';
const SUBJECT='11000000-0000-4000-8000-000000000071';
const validSession='9'.repeat(64);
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
  const r=await api(table+'?'+filter+'&select='+select);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body),JSON.stringify(r));
  return r.body;
}
async function one(table,id,select){
  const r=await rows(table,'id=eq.'+id,select);
  assert.equal(r.length,1,JSON.stringify({table,id,r}));
  return r[0];
}
const currentGate=async id=>{
  const r=await rows('m059_student_write_gates',
    'student_id=eq.'+id,'revision');
  return r.length?r[0].revision:0;
};
const deny=r=>assert.ok([401,403,404].includes(r.status),
  'M105_DIRECT_IDENTITY_OR_SCOPE_BYPASS '+JSON.stringify(r));
const guarded=(payload,id,session=validSession)=>
  rpc('m104_guarded_journal_write',{
    p_session_digest:session,p_operation:'create',
    p_payload:payload,p_expected_revision:0,p_request_id:id
  });

for(let i=0;i<65;i++){
  const p=await rpc('m047_resolve_staff_session',{p_session_digest:validSession});
  if([401,403,404].includes(p.status))break;
  if(i===64)throw Error('M105_STAFF_RPC_PRIVILEGE_CACHE_NOT_READY '+JSON.stringify(p));
  await sleep(100);
}

test('M-105 service JWT cannot read, forge, or mutate private session and student scopes',async()=>{
  deny(await api('m047_staff_sessions?select=session_digest&limit=1'));
  deny(await api('m049_staff_student_scopes?select=staff_id,student_id&limit=1'));
  deny(await api('m047_staff_sessions',{
    method:'POST',data:{session_digest:'f'.repeat(64),staff_id:admin,
      issued_role:'academic_admin',auth_epoch:0,
      created_at:'2027-01-01T00:00:00Z',expires_at:'2027-01-01T01:00:00Z'}
  }));
  deny(await api('m047_staff_sessions?session_digest=eq.'+validSession,{
    method:'PATCH',data:{revoked_at:'2027-01-01T00:00:01Z'}
  }));
  deny(await api('m049_staff_student_scopes',{
    method:'POST',data:{staff_id:admin,student_id:D,grant_kind:'manage'}
  }));
  deny(await api('m049_staff_student_scopes?staff_id=eq.'+admin+'&student_id=eq.'+A,{
    method:'PATCH',data:{grant_kind:'read'}
  }));
  deny(await api('m049_staff_student_scopes?staff_id=eq.'+admin+'&student_id=eq.'+C,{
    method:'DELETE'
  }));
});

test('M-105 service JWT cannot invoke old session issuance/revocation/scope helpers',async()=>{
  for(const [name,args] of [
    ['m047_issue_staff_session',{p_session_digest:'f'.repeat(64),p_staff_id:admin}],
    ['m047_resolve_staff_session',{p_session_digest:validSession}],
    ['m047_revoke_staff_session',{p_session_digest:validSession}],
    ['m047_revoke_all_staff_sessions',{p_staff_id:admin}],
    ['m049_authorize_scoped_object',{
      p_session_digest:validSession,p_resource_type:'student',
      p_resource_id:D,p_action:'write'}],
    ['m049_get_synthetic_student_note',{
      p_session_digest:validSession,p_student_id:A}],
    ['m049_save_synthetic_student_note',{
      p_session_digest:validSession,p_student_id:A,
      p_request_id:'m105-invalid-helper',p_note:'not allowed'}],
  ]){
    const response=await rpc(name,args);
    deny(response);
  }
});

test('M-105 guarded journal remains usable with real synthetic grant; D stays denied',async()=>{
  const t=await one('teachers',TEACHER,'name,is_active');
  const sub=await one('subjects',SUBJECT,'name,is_active');
  const [a,c,d]=await Promise.all([
    one('students',A,'id,code,name,category,is_active'),
    one('students',C,'id,code,name,category,is_active'),
    one('students',D,'id,code,name,category,is_active'),
  ]);
  for(const row of [t,sub,a,c,d])assert.equal(row.is_active,true);
  const payload=(key,student)=>({
    sessionKey:key,kakakPengajar:t.name,mataPelajaran:sub.name,
    tanggal:'2027-12-15',materiPelajaran:'M105 private scope',
    siswa:[{id:student.code,kategori:student.category,nama:student.name,
      status:'Hadir',nilai:'88',catatanAkademis:'M105 synthetic',
      catatanSikap:'M105 synthetic'}]
  });
  const beforeC=await currentGate(C);
  const beforeD=await currentGate(D);
  const bad=await guarded(payload('M105-SCOPE-D',d),'m105-scope-denied-d');
  assert.equal(bad.status,200,JSON.stringify(bad));
  assert.deepEqual(bad.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal((await rows('journals','session_key=eq.M105-SCOPE-D','id')).length,0);
  assert.equal(await currentGate(D),beforeD);
  const unauthorized=await guarded(payload('M105-AUDITOR',a),
    'm105-auditor-denied','b'.repeat(64));
  assert.equal(unauthorized.status,200,JSON.stringify(unauthorized));
  assert.deepEqual(unauthorized.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const ok=await guarded(payload('M105-AUTHORIZED-C',c),'m105-authorized-c');
  assert.equal(ok.status,200,JSON.stringify(ok));
  assert.equal(ok.body?.success,true,JSON.stringify(ok));
  assert.equal(ok.body.actorId,admin);
  assert.deepEqual(ok.body.affectedStudents,[C]);
  assert.equal(await currentGate(C),beforeC+1);
  const audit=await rows('m104_journal_write_audits',
    'request_id=eq.m105-authorized-c','actor_id,affected_students,journal_id');
  assert.equal(audit.length,1);
  assert.equal(audit[0].actor_id,admin);
  assert.deepEqual(audit[0].affected_students,[C]);
});
