import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {saveScopedAcademicProfileCandidate,StaffProfileCandidateError}
  from '../server/api/_lib/staffAcademicProfileCandidate.js';
import {STAFF_SESSION_COOKIE} from '../server/api/_lib/staffIndividualSession.js';
const student='20000000-0000-4000-8000-000000000071';
const other='20000000-0000-4000-8000-000000000072';
const token=crypto.randomBytes(32).toString('base64url');
const digest=crypto.createHash('sha256')
  .update('jurnalgenius:staff-session:v1:'+token).digest('hex');
const original={
  expectedVersion:0,nis:'TEST ONLY',className:'Kelas Fiktif',
  birthPlace:'Contoh',birthDate:'2014-05-12',program:'Reguler',
  guardianName:'Wali Fiktif',guardianPhone:'00000000',
  guardianAddress:'Alamat Fiktif',registeredOn:'2026-08-01',
};
const request=(changes={})=>({
  url:'/api/admin/student-profiles/'+student,method:'PUT',
  headers:{cookie:STAFF_SESSION_COOKIE+'='+token,
    'x-jg-request-id':'m051-unit-request-001'},
  body:{...original},...changes,
});
test('M-051 adapter accepts existing profile form but derives object and session from request',async()=>{
  let call;
  const value={success:true,status:'created',studentId:student,version:1};
  const result=await saveScopedAcademicProfileCandidate(request(),{
    rest:async(path,options)=>{
      call={path,options};
      return {ok:true,status:200,json:async()=>value};
    },
  });
  assert.deepEqual(result,{studentId:student,version:1,status:'created'});
  assert.ok(Object.isFrozen(result));
  assert.equal(call.path,'rpc/m051_save_scoped_profile_candidate');
  const sent=JSON.parse(call.options.body);
  assert.deepEqual(Object.keys(sent).sort(),[
    'p_data','p_expected_version','p_request_id','p_session_digest','p_student_id',
  ]);
  assert.equal(sent.p_session_digest,digest);
  assert.equal(sent.p_student_id,student);
  assert.equal(sent.p_expected_version,0);
  assert.equal(sent.p_data.guardianName,'Wali Fiktif');
  assert.ok(!JSON.stringify(result).includes('Wali Fiktif'));
});
test('M-051 no arbitrary route/ID, missing header or cookie can reach DB',async()=>{
  let calls=0;
  const rest=async()=>{calls++;throw Error('SHOULD_NOT_BE_CALLED');};
  for(const req of [
    request({url:'/api/admin/student-profiles/'+other,method:'GET'}),
    request({url:'/api/admin/report-draft-archives/'+student+'/export',method:'PUT'}),
    request({url:'/api/admin/student-profiles/%32'+student.slice(1)}),
    request({url:'/api/admin/student-profiles/../../untrusted'}),
    request({headers:{cookie:STAFF_SESSION_COOKIE+'='+token}}),
    request({headers:{'x-jg-request-id':'m051-unit-request-001'}}),
    request({headers:{cookie:STAFF_SESSION_COOKIE+'='+token,
      'x-jg-request-id':'bad'}}),
    request({body:{...original,rogueField:'DENY'}}),
    request({body:{...original,expectedVersion:-1}}),
    request({body:{...original,guardianAddress:'X'.repeat(1600)}}),
  ]){
    await assert.rejects(saveScopedAcademicProfileCandidate(req,{rest}),
      StaffProfileCandidateError);
  }
  assert.equal(calls,0);
});
test('M-051 fail-closed SQL error and mismatched/overshared RPC response',async()=>{
  const cases=[
    {success:true,status:'created',studentId:other,version:1},
    {success:true,status:'invalid',studentId:student,version:1},
    {success:false,status:'created',studentId:student,version:1},
    {success:true,status:'created',studentId:student,version:0},
    {success:true,status:'reused',studentId:student,version:'1'},
    {success:true,status:'created',studentId:student,version:1,secret:'DO_NOT_LEAK'},
    [],
    {},
  ];
  for(const value of cases)await assert.rejects(
    saveScopedAcademicProfileCandidate(request(),{
      rest:async()=>({ok:true,status:200,json:async()=>value}),
    }),StaffProfileCandidateError);
  assert.equal(await saveScopedAcademicProfileCandidate(request(),{
    rest:async()=>({ok:true,status:200,json:async()=>null}),
  }),null);
  await assert.rejects(saveScopedAcademicProfileCandidate(request(),{
    rest:async()=>{throw Error('PostgREST unavailable');},
  }),StaffProfileCandidateError);
});
test('M-051 candidate never used by current live academic handlers',()=>{
  for(const path of [
    '../server/api/admin/login.js',
    '../server/api/admin/student-profiles/[id].js',
    '../server/api/admin/student-attitudes.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
  ]){
    const code=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(code,/staffAcademicProfileCandidate|m051_save_scoped_profile_candidate/);
  }
});
