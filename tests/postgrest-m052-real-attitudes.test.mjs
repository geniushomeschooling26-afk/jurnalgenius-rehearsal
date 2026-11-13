import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';
import {saveScopedMonthlyAttitudesCandidate,StaffAttitudesCandidateError}
  from '../server/api/_lib/staffMonthlyAttitudesCandidate.js';
import {STAFF_SESSION_COOKIE} from '../server/api/_lib/staffIndividualSession.js';

const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M052_EPHEMERAL_LOCAL_POSTGREST_REQUIRED');
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const at=Math.floor(Date.now()/1000);
const signed=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:at,exp:at+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const rest=(path,options={})=>fetch(base+'/'+path,{
  ...options,redirect:'manual',
  headers:{...options.headers,Authorization:'Bearer '+jwt},
});
const sessions=makeStaffSessionStore({rest});
const receiptSecret='m052-ci-only-keyed-receipt-entropy-123456789abcdef';
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ADMIN='47000000-0000-4000-8000-000000000001';
const AUDITOR='47000000-0000-4000-8000-000000000002';
const AUG='2026-08',SEP='2026-09';
const grades={
  expectedVersion:0,kerajinan:'A',kesopanan:'',kedisiplinan:'B',
  tanggungJawab:'',toleransi:'',komunikasi:'C',
};
function login(){
  const token=crypto.randomBytes(32).toString('base64url');
  return {cookie:STAFF_SESSION_COOKIE+'='+token,
    digest:crypto.createHash('sha256').update(
      'jurnalgenius:staff-session:v1:'+token).digest('hex')};
}
function req(cookie,studentId,month,requestId,body){
  return {method:'PUT',
    url:'/api/admin/student-attitudes?studentId='+studentId+'&month='+month,
    query:{studentId,month},headers:{cookie,'x-jg-request-id':requestId},
    body};
}
function save(input){return saveScopedMonthlyAttitudesCandidate(input,{
  rest,receiptSecret,
});}
async function rows(path){
  const r=await rest(path);
  assert.equal(r.status,200,path);
  return r.json();
}
test('M-052 real monthly attitude table: 12 identical concurrent writes -> exactly 1 row/audit',async()=>{
  const admin=login(),auditor=login();
  assert.equal(await sessions.issue(admin.digest,ADMIN),true);
  assert.equal(await sessions.issue(auditor.digest,AUDITOR),true);
  const first=()=>save(req(admin.cookie,A,AUG,
    'm052-integration-create-aug',grades));
  const concurrent=await Promise.all(Array.from({length:12},first));
  assert.equal(concurrent.filter(x=>x?.status==='created').length,1);
  assert.equal(concurrent.filter(x=>x?.status==='reused').length,11);
  assert.ok(concurrent.every(x=>x?.version===1&&x?.month===AUG));
  const august=await rows('student_monthly_attitudes?student_id=eq.'+A+
    '&report_month=eq.2026-08-01&select=id,version,kerajinan,kedisiplinan,kesopanan');
  assert.equal(august.length,1);
  assert.equal(august[0].version,1);
  assert.equal(august[0].kerajinan,'A');
  assert.equal(august[0].kedisiplinan,'B');
  assert.equal(august[0].kesopanan,null);
  const receipts=await rows('m052_attitude_write_receipts'
    +'?request_id=eq.m052-integration-create-aug'
    +'&select=result_version,attitude_id,payload_mac');
  assert.equal(receipts.length,1);
  assert.equal(receipts[0].result_version,1);
  assert.equal(receipts[0].attitude_id,august[0].id);
  assert.match(receipts[0].payload_mac,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(receipts).includes('"kerajinan"'));

  await assert.rejects(save(req(admin.cookie,A,AUG,
    'm052-integration-create-aug',{...grades,kerajinan:'D'})),
    StaffAttitudesCandidateError);
  await assert.rejects(save(req(admin.cookie,A,SEP,
    'm052-integration-create-aug',grades)),StaffAttitudesCandidateError);
  assert.equal(await save(req(auditor.cookie,B,AUG,
    'm052-integration-forbidden-auditor',grades)),null);
  assert.equal(await save(req(admin.cookie,B,AUG,
    'm052-integration-forbidden-student',grades)),null);

  const race=await Promise.allSettled(Array.from({length:6},(_,i)=>
    save(req(admin.cookie,A,AUG,'m052-integration-cas-'+i,{
      ...grades,expectedVersion:1,
      kerajinan:['A','B','C','D','A','B'][i],
      kesopanan:['A','B','C','D','B','C'][i],
    }))));
  assert.equal(race.filter(x=>x.status==='fulfilled'
    &&x.value?.status==='created').length,1);
  assert.equal(race.filter(x=>x.status==='rejected').length,5);
  const changed=await rows('student_monthly_attitudes?student_id=eq.'+A+
    '&report_month=eq.2026-08-01&select=id,version,kerajinan,kesopanan');
  assert.equal(changed.length,1);
  assert.equal(changed[0].version,2);
  assert.equal(changed[0].id,august[0].id);
  const winners=await rows('m052_attitude_write_receipts'
    +'?request_id=like.m052-integration-cas-*'
    +'&select=request_id,attitude_id');
  assert.equal(winners.length,1);
  assert.equal(winners[0].attitude_id,august[0].id);

  // Monthly uniqueness: a separate month creates a distinct row + audit ID,
  // without mutating the previously stored August grade history.
  const september=await save(req(admin.cookie,A,SEP,
    'm052-integration-create-sep',{...grades,kerajinan:'D'}));
  assert.equal(september?.version,1);
  assert.equal(september?.month,SEP);
  assert.equal(september?.status,'created');
  const months=await rows('student_monthly_attitudes?student_id=eq.'+A+
    '&report_month=in.(2026-08-01,2026-09-01)'
    +'&select=id,report_month,version&order=report_month.asc');
  assert.equal(months.length,2);
  assert.notEqual(months[0].id,months[1].id);
  assert.equal(months[0].version,2);
  assert.equal(months[1].version,1);

  assert.equal(await sessions.revoke(admin.digest),true);
  assert.equal(await save(req(admin.cookie,A,AUG,
    'm052-integration-create-aug',grades)),null,
    'revoked sessions must not be allowed to replay old receipts');
  assert.equal(await sessions.revoke(auditor.digest),true);
});
test('M-052 API and raw table remain inaccessible to anonymous browsers',async()=>{
  const payload={
    p_session_digest:'a'.repeat(64),p_student_id:A,p_month:'2026-08-01',
    p_request_id:'m052-anonymous-attempt',p_expected_version:0,
    p_grades:{},p_payload_mac:'b'.repeat(64),
  };
  const a=await fetch(base+'/rpc/m052_save_scoped_attitudes_candidate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  });
  assert.ok([401,403,404].includes(a.status));
  const b=await fetch(base+'/m052_attitude_write_receipts?select=request_id');
  assert.ok([401,403,404].includes(b.status));
});
