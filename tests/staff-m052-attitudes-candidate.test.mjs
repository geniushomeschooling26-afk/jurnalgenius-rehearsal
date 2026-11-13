import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  saveScopedMonthlyAttitudesCandidate,StaffAttitudesCandidateError,
} from '../server/api/_lib/staffMonthlyAttitudesCandidate.js';
import {STAFF_SESSION_COOKIE} from '../server/api/_lib/staffIndividualSession.js';

const student='20000000-0000-4000-8000-000000000071';
const other='20000000-0000-4000-8000-000000000072';
const month='2026-08';
const secret='m052-test-dedicated-hmac-key-very-long-and-private';
const token=crypto.randomBytes(32).toString('base64url');
const digest=crypto.createHash('sha256')
  .update('jurnalgenius:staff-session:v1:'+token).digest('hex');
const grades={
  expectedVersion:0,kerajinan:'A',kesopanan:'',
  kedisiplinan:'B',tanggungJawab:'',toleransi:'',komunikasi:'C',
};
function makeRequest(overrides={}){
  return {
    url:'/api/admin/student-attitudes?studentId='+student+'&month='+month,
    method:'PUT',query:{studentId:student,month},body:{...grades},
    headers:{cookie:STAFF_SESSION_COOKIE+'='+token,
      'x-jg-request-id':'m052-test-unit-12345'},
    ...overrides,
  };
}
const invoke=(req,rest,opts={})=>
  saveScopedMonthlyAttitudesCandidate(req,{rest,receiptSecret:secret,...opts});

test('M-052 exact live form and URL are validated, student/month bound to MAC',async()=>{
  let called;
  const result=await invoke(makeRequest(),async(path,options)=>{
    called={path,options};
    return {ok:true,status:200,json:async()=>({
      success:true,studentId:student,month,version:1,status:'created',
    })};
  });
  assert.deepEqual(result,{studentId:student,month,version:1,status:'created'});
  assert.ok(Object.isFrozen(result));
  assert.equal(called.path,'rpc/m052_save_scoped_attitudes_candidate');
  assert.equal(called.options.method,'POST');
  const data=JSON.parse(called.options.body);
  assert.deepEqual(Object.keys(data).sort(),[
    'p_expected_version','p_grades','p_month','p_payload_mac',
    'p_request_id','p_session_digest','p_student_id',
  ]);
  assert.equal(data.p_student_id,student);
  assert.equal(data.p_month,month+'-01');
  assert.equal(data.p_session_digest,digest);
  assert.equal(data.p_expected_version,0);
  assert.deepEqual(data.p_grades,{
    kerajinan:'A',kesopanan:null,kedisiplinan:'B',
    tanggungJawab:null,toleransi:null,komunikasi:'C',
  });
  assert.match(data.p_payload_mac,/^[a-f0-9]{64}$/);
  const expected=crypto.createHmac('sha256',secret)
    .update('jurnalgenius:m052:attitudes:v1:')
    .update(JSON.stringify({studentId:student,month,expectedVersion:0,
      grades:data.p_grades})).digest('hex');
  assert.equal(data.p_payload_mac,expected);
  assert.ok(!JSON.stringify(result).includes('kerajinan'));
  assert.ok(!JSON.stringify(data).includes(secret));
});
test('M-052 rejects arbitrary methods, duplicate/mismatched query and invalid grades before DB',async()=>{
  let hits=0;
  const rest=async()=>{hits++;throw Error('should not call');};
  const bad=[
    makeRequest({method:'POST'}),
    makeRequest({method:'GET'}),
    makeRequest({url:'/api/admin/student-attitudes?studentId='+other+'&month='+month}),
    makeRequest({url:'/api/admin/student-attitudes?studentId='+student+'&month=2026-09'}),
    makeRequest({url:'/api/admin/student-attitudes?studentId='+student+
      '&studentId='+student+'&month='+month}),
    makeRequest({url:'/api/admin/student-attitudes?studentId='+student+
      '&month='+month+'&role=academic_admin'}),
    makeRequest({url:'/api/admin/student-attitudes/%2e%2e?studentId='+student+
      '&month='+month}),
    makeRequest({url:'/api/admin/student-attitudes'}),
    makeRequest({query:{studentId:other,month}}),
    makeRequest({query:{studentId:student,month:'2026-13'}}),
    makeRequest({body:{...grades,rogueField:'A'}}),
    makeRequest({body:{...grades,kerajinan:'Z'}}),
    makeRequest({body:{...grades,expectedVersion:-1}}),
    makeRequest({body:{...grades,komunikasi:null}}),
    makeRequest({headers:{cookie:STAFF_SESSION_COOKIE+'='+token}}),
    makeRequest({headers:{'x-jg-request-id':'m052-test-unit-12345'}}),
    makeRequest({headers:{cookie:STAFF_SESSION_COOKIE+'='+token,'x-jg-request-id':'bad'}}),
  ];
  for(const input of bad){
    await assert.rejects(invoke(input,rest),StaffAttitudesCandidateError);
  }
  await assert.rejects(invoke(makeRequest(),rest,{receiptSecret:'short'}),
    StaffAttitudesCandidateError);
  assert.equal(hits,0,'never call DB for malformed requests');
});
test('M-052 fail-closed invalid DB results, unexpected fields, SQL outage',async()=>{
  const invalid=[
    {success:true,status:'created',studentId:other,month,version:1},
    {success:true,status:'created',studentId:student,month:'2026-09',version:1},
    {success:true,status:'invalid',studentId:student,month,version:1},
    {success:false,status:'created',studentId:student,month,version:1},
    {success:true,status:'created',studentId:student,month,version:0},
    {success:true,status:'reused',studentId:student,month,version:'1'},
    {success:true,status:'created',studentId:student,month,version:1,extra:'leak'},
    [],
    false,
  ];
  for(const value of invalid)await assert.rejects(
    invoke(makeRequest(),async()=>({ok:true,status:200,json:async()=>value})),
    StaffAttitudesCandidateError);
  assert.equal(await invoke(makeRequest(),
    async()=>({ok:true,status:200,json:async()=>null})),null);
  await assert.rejects(invoke(makeRequest(),async()=>{throw Error('DB DOWN');}),
    StaffAttitudesCandidateError);
});
test('M-052 is not imported by any active academic or login route',()=>{
  for(const path of [
    '../server/api/admin/login.js',
    '../server/api/admin/student-profiles/[id].js',
    '../server/api/admin/student-attitudes.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
  ]){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/staffMonthlyAttitudesCandidate|m052_save_scoped_attitudes_candidate/,
      'M-052 must not be connected to live routes');
  }
});
