import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';
import {saveScopedAcademicProfileCandidate,StaffProfileCandidateError}
  from '../server/api/_lib/staffAcademicProfileCandidate.js';
import {STAFF_SESSION_COOKIE} from '../server/api/_lib/staffIndividualSession.js';

// No access to staging or Production. Real PostgreSQL in GitHub Actions only.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M051_LOCAL_EPHEMERAL_DB_REQUIRED');
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const at=Math.floor(Date.now()/1000);
const signed=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role:'service_role',iat:at,exp:at+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const rest=(path,options={})=>fetch(base+'/'+path,{
  ...options,redirect:'manual',
  headers:{...options.headers,Authorization:'Bearer '+jwt},
});
const sessions=makeStaffSessionStore({rest});
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ADMIN='47000000-0000-4000-8000-000000000001';
const AUDITOR='47000000-0000-4000-8000-000000000002';
const values={expectedVersion:0,nis:'M051-FICTITIOUS',
  className:'Kelas Fiktif',birthPlace:'Contoh',birthDate:'2014-05-12',
  program:'Reguler',guardianName:'Wali Fiktif',guardianPhone:'000000000',
  guardianAddress:'Alamat Fiktif',registeredOn:'2026-08-01'};
function session(){
  const token=crypto.randomBytes(32).toString('base64url');
  return {cookie:STAFF_SESSION_COOKIE+'='+token,
    digest:crypto.createHash('sha256').update(
      'jurnalgenius:staff-session:v1:'+token).digest('hex')};
}
function req(cookie,studentId,requestId,data){
  return {method:'PUT',url:'/api/admin/student-profiles/'+studentId,
    headers:{cookie,'x-jg-request-id':requestId},body:data};
}
async function rows(path){
  const r=await rest(path);
  assert.equal(r.status,200,path);
  return r.json();
}
test('M-051 real student profile row: exactly-once and immutable audit on 10 concurrent HTTP retries',async()=>{
  const admin=session(),auditor=session();
  assert.equal(await sessions.issue(admin.digest,ADMIN),true);
  assert.equal(await sessions.issue(auditor.digest,AUDITOR),true);
  const call=()=>saveScopedAcademicProfileCandidate(req(admin.cookie,
    A,'m051-integration-duplicate-create',values),{rest});
  const results=await Promise.all(Array.from({length:10},call));
  assert.equal(results.filter(x=>x?.status==='created').length,1);
  assert.equal(results.filter(x=>x?.status==='reused').length,9);
  assert.ok(results.every(x=>x?.version===1));
  const profile=await rows('student_academic_profiles?student_id=eq.'+A+
    '&select=version,guardian_name,class_name');
  assert.deepEqual(profile,[{version:1,guardian_name:'Wali Fiktif',
    class_name:'Kelas Fiktif'}]);
  const audit=await rows('m051_profile_write_receipts?request_id=eq.m051-integration-duplicate-create'
    +'&select=request_id,result_version,payload_sha256');
  assert.equal(audit.length,1);
  assert.equal(audit[0].result_version,1);
  assert.match(audit[0].payload_sha256,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(audit).includes('Wali Fiktif'));

  await assert.rejects(saveScopedAcademicProfileCandidate(req(admin.cookie,
    A,'m051-integration-duplicate-create',
    {...values,guardianName:'Different fictitious guardian'}),{rest}),
    StaffProfileCandidateError);
  assert.equal(await saveScopedAcademicProfileCandidate(req(auditor.cookie,
    B,'m051-integration-denied-auditor',values),{rest}),null);
  assert.equal(await saveScopedAcademicProfileCandidate(req(admin.cookie,
    B,'m051-integration-denied-other-student',values),{rest}),null);

  const competing=await Promise.allSettled(Array.from({length:6},(_,i)=>
    saveScopedAcademicProfileCandidate(req(admin.cookie,A,
      'm051-integration-race-'+i,{...values,expectedVersion:1,
        className:'Versi Dua Fiktif '+i}),{rest})));
  assert.equal(competing.filter(x=>x.status==='fulfilled'
    &&x.value?.status==='created').length,1);
  assert.equal(competing.filter(x=>x.status==='rejected').length,5);
  const updated=await rows('student_academic_profiles?student_id=eq.'+A+
    '&select=version,class_name');
  assert.equal(updated[0].version,2);
  assert.match(updated[0].class_name,/^Versi Dua Fiktif [0-5]$/);
  const receipts=await rows('m051_profile_write_receipts?request_id=like.m051-integration-race-*'
    +'&select=request_id');
  assert.equal(receipts.length,1);

  assert.equal(await sessions.revoke(admin.digest),true);
  assert.equal(await saveScopedAcademicProfileCandidate(req(admin.cookie,
    A,'m051-integration-duplicate-create',values),{rest}),null);
  assert.equal(await sessions.revoke(auditor.digest),true);
});

test('M-051 untrusted PostgREST anonymous credentials cannot invoke profile candidate RPC',async()=>{
  const response=await fetch(base+'/rpc/m051_save_scoped_profile_candidate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      p_session_digest:'a'.repeat(64),p_student_id:A,
      p_request_id:'m051-anon-request',p_expected_version:0,p_data:{},
    }),
  });
  assert.ok([401,403,404].includes(response.status));
});
