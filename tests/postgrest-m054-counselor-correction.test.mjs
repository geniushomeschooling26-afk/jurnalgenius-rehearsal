import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {reopenCounselorReportCandidate,CounselorCorrectionCandidateError}
  from '../server/api/_lib/counselorCorrectionCandidate.js';
import {buildSubmittedCounselorQuery}
  from '../server/api/_lib/studentMonthlyPreview.js';

// Live HTTP requests against disposable PostgreSQL/PostgREST CI only.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M054_LOCAL_CI_POSTGRES_REQUIRED');
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const sec=Math.floor(Date.now()/1000);
const raw=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:sec,exp:sec+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
async function rest(path,opts={}){
  return fetch(base+'/'+path,{...opts,redirect:'manual',
    headers:{...opts.headers,Authorization:'Bearer '+jwt}});
}
async function query(path){
  const r=await rest(path);
  assert.equal(r.status,200,path);
  return r.json();
}
async function rpc(action,payload,actor=OWNER){
  const r=await rest('rpc/counselor_write_report',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_actor_teacher_id:actor,p_action:action,p_payload:payload}),
  });
  assert.equal(r.status,200,action);
  return r.json();
}
const OWNER='10000000-0000-4000-8000-000000000072';
const OTHER='10000000-0000-4000-8000-000000000071';
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-07';
const included=()=>query(buildSubmittedCounselorQuery(STUDENT,MONTH));

test('M-054 PostgREST: submitted -> reopen -> excluded -> edit -> submit -> included with one audit per action',async()=>{
  const created=await rpc('create',{
    studentId:STUDENT,month:MONTH+'-01',
    behaviorDescription:'M054_ORIGINAL_PRIVATE_SYNTHETIC',
    followUpPlan:'M054_ORIGINAL_FOLLOWUP_SYNTHETIC',
  });
  assert.equal(created.success,true,JSON.stringify(created));
  const report=created.data.id;
  assert.equal(created.data.status,'draft');
  assert.deepEqual(await included(),[],'new draft must not appear before submit');
  const first=await rpc('submit',{reportId:report,expectedVersion:1});
  assert.equal(first.success,true);
  assert.equal(first.data.version,2);
  assert.equal((await included())[0].behavior_description,
    'M054_ORIGINAL_PRIVATE_SYNTHETIC');

  const wrong=await reopenCounselorReportCandidate(OTHER,report,2,
    'm054-wrong-owner-request',{rest});
  assert.deepEqual(wrong,{success:false,code:'REPORT_NOT_FOUND'});
  assert.equal((await included()).length,1);

  const concurrent=await Promise.all(Array.from({length:10},
    ()=>reopenCounselorReportCandidate(OWNER,report,2,
      'm054-real-duplicate-reopen',{rest})));
  assert.equal(concurrent.filter(v=>v.status==='created').length,1);
  assert.equal(concurrent.filter(v=>v.status==='reused').length,9);
  assert.ok(concurrent.every(v=>v.version===3));
  assert.deepEqual(await included(),[],
    'reopened note is withheld automatically from a new parent-report preview');
  const after=await query('counselor_reports?id=eq.'+report+'&select=status,version');
  assert.deepEqual(after,[{status:'draft',version:3}]);
  const events=await query('counselor_report_events?report_id=eq.'+report
    +'&select=action,actor_role,actor_teacher_id,report_version'
    +'&order=report_version.asc');
  assert.deepEqual(events.map(e=>e.action),['created','submitted','reopened_for_correction']);
  assert.deepEqual(events.map(e=>e.report_version),[1,2,3]);
  assert.equal(events[2].actor_role,'counselor');
  assert.equal(events[2].actor_teacher_id,OWNER);

  await assert.rejects(reopenCounselorReportCandidate(OWNER,report,3,
    'm054-real-duplicate-reopen',{rest}),CounselorCorrectionCandidateError);
  await assert.rejects(reopenCounselorReportCandidate(OWNER,report,2,
    'm054-stale-reopen',{rest}),CounselorCorrectionCandidateError);
  await assert.rejects(reopenCounselorReportCandidate(OWNER,report,3,
    'm054-draft-cannot-reopen',{rest}),CounselorCorrectionCandidateError);

  const edited=await rpc('edit',{reportId:report,expectedVersion:3,
    behaviorDescription:'M054_CORRECTED_DESCRIPTION',
    followUpPlan:'M054_CORRECTED_FOLLOWUP'});
  assert.equal(edited.success,true);
  assert.equal(edited.data.version,4);
  assert.deepEqual(await included(),[],'edited but unsent text remains hidden');
  const resubmitted=await rpc('submit',{reportId:report,expectedVersion:4});
  assert.equal(resubmitted.success,true);
  assert.equal(resubmitted.data.version,5);
  const visible=await included();
  assert.equal(visible.length,1);
  assert.equal(visible[0].status,'submitted');
  assert.equal(visible[0].behavior_description,'M054_CORRECTED_DESCRIPTION');
  assert.equal(visible[0].follow_up_plan,'M054_CORRECTED_FOLLOWUP');
  const history=await query('counselor_report_events?report_id=eq.'+report
    +'&select=action,report_version&order=report_version.asc');
  assert.deepEqual(history.map(e=>e.action),[
    'created','submitted','reopened_for_correction','edited','submitted',
  ]);
  assert.deepEqual(history.map(e=>e.report_version),[1,2,3,4,5]);

  const receipts=await query('m054_counselor_correction_receipts?'
    +'report_id=eq.'+report+'&select=request_id,result_version');
  assert.deepEqual(receipts,[{
    request_id:'m054-real-duplicate-reopen',result_version:3,
  }],'10 HTTP retries must produce just one receipt');

  // Different IDs competing on the same expected revision: only one may
  // reopen, never double-increment or create a duplicate audit.
  const race=await Promise.allSettled(Array.from({length:6},(_,i)=>
    reopenCounselorReportCandidate(OWNER,report,5,
      'm054-real-cas-'+i,{rest})));
  assert.equal(race.filter(v=>v.status==='fulfilled'
    &&v.value?.status==='created').length,1);
  assert.equal(race.filter(v=>v.status==='rejected').length,5);
  assert.deepEqual(await included(),[]);
  const final=await query('counselor_reports?id=eq.'+report+'&select=version,status');
  assert.deepEqual(final,[{version:6,status:'draft'}]);
  const winning=await query('m054_counselor_correction_receipts?'
    +'request_id=like.m054-real-cas-*'
    +'&select=request_id,result_version');
  assert.equal(winning.length,1);
  assert.equal(winning[0].result_version,6);
});
test('M-054 anonymous browsers cannot call counselor correction or query receipts',async()=>{
  const payload={
    p_actor_teacher_id:OWNER,
    p_report_id:'50000000-0000-4000-8000-000000000073',
    p_expected_version:1,p_request_id:'m054-anon-attack-request',
  };
  const r=await fetch(base+'/rpc/m054_reopen_submitted_counselor_candidate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  });
  assert.ok([401,403,404].includes(r.status),r.status);
  const table=await fetch(base+'/m054_counselor_correction_receipts?select=request_id');
  assert.ok([401,403,404].includes(table.status));
});
