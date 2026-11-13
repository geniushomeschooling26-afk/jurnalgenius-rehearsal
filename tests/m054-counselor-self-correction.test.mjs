import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reopenCounselorReportCandidate,CounselorCorrectionCandidateError}
  from '../server/api/_lib/counselorCorrectionCandidate.js';

const teacher='10000000-0000-4000-8000-000000000072';
const other='10000000-0000-4000-8000-000000000071';
const report='50000000-0000-4000-8000-000000000071';
const requestId='m054-unit-request-123456';

test('M-054 candidate RPC receives authenticated teacher, report and revision only',async()=>{
  let captured;
  const rest=async(path,options)=>{
    captured={path,options};
    return {ok:true,status:200,json:async()=>({
      success:true,reportId:report,version:3,status:'created',
    })};
  };
  const result=await reopenCounselorReportCandidate(teacher,report,2,requestId,{rest});
  assert.deepEqual(result,{success:true,reportId:report,version:3,status:'created'});
  assert.ok(Object.isFrozen(result));
  assert.equal(captured.path,'rpc/m054_reopen_submitted_counselor_candidate');
  assert.equal(captured.options.method,'POST');
  assert.deepEqual(JSON.parse(captured.options.body),{
    p_actor_teacher_id:teacher,p_report_id:report,p_expected_version:2,p_request_id:requestId,
  });
  assert.equal(captured.options.timeoutMs,10000);
});
test('M-054 rejects invalid request before PostgREST transport',async()=>{
  let calls=0;
  const rest=async()=>{calls++;throw Error('NO_SQL_EXPECTED');};
  for(const args of [
    [null,report,2,requestId],[other,'invalid',2,requestId],
    [teacher,report,0,requestId],[teacher,report,-1,requestId],
    [teacher,report,1.1,requestId],[teacher,report,2,'short'],
    [teacher,report,2,'x'.repeat(81)],[teacher,report,2,null],
  ])await assert.rejects(reopenCounselorReportCandidate(...args,{rest}),
    CounselorCorrectionCandidateError);
  assert.equal(calls,0);
});
test('M-054 malformed DB success/error and transport failures fail closed',async()=>{
  for(const invalid of [
    {success:true,status:'created',reportId:other,version:3},
    {success:true,status:'created',reportId:report,version:4},
    {success:true,status:'reused',reportId:report,version:'3'},
    {success:true,status:'hidden',reportId:report,version:3},
    {success:true,status:'created',reportId:report,version:3,notes:'PII'},
    false,[],{success:false,code:'UNKNOWN'},
  ]){
    await assert.rejects(reopenCounselorReportCandidate(
      teacher,report,2,requestId,{
        rest:async()=>({ok:true,status:200,json:async()=>invalid}),
      }),CounselorCorrectionCandidateError);
  }
  for(const code of ['REPORT_NOT_FOUND','COUNSELOR_INACTIVE','INVALID_INPUT']){
    const result=await reopenCounselorReportCandidate(teacher,report,2,requestId,{
      rest:async()=>({ok:true,status:200,json:async()=>({success:false,code})}),
    });
    assert.deepEqual(result,{success:false,code});
  }
  await assert.rejects(reopenCounselorReportCandidate(teacher,report,2,requestId,{
    rest:async()=>{throw Error('DB_OFFLINE');},
  }),CounselorCorrectionCandidateError);
});
test('M-054 candidate not wired to counselor routes without approved SQL migration',()=>{
  for(const path of [
    '../server/api/router.js',
    '../server/api/counselor/reports/[id].js',
    '../server/api/counselor/reports/[id]/submit.js',
    '../server/api/_lib/counselorReports.js',
    '../src/features/counselor/CounselorReportPage.jsx',
  ]){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/m054_reopen_submitted_counselor_candidate|reopenCounselorReportCandidate/,
      'DORMANT M054 correction must not be exposed in live routes');
  }
});
