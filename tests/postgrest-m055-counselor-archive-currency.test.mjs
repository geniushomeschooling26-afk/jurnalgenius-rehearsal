import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {snapshotDigest} from '../server/api/_lib/studentReportDraftArchives.js';
import {checkCounselorArchiveFreshness}
  from '../server/api/_lib/counselorArchiveFreshness.js';
import {reopenCounselorReportCandidate}
  from '../server/api/_lib/counselorCorrectionCandidate.js';

const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M055_EPHEMERAL_ONLY_LOCAL_POSTGREST_REQUIRED');
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signing=encode({alg:'HS256',typ:'JWT'})+'.'
  +encode({role:'service_role',iat:now,exp:now+1800});
const jwt=signing+'.'+crypto.createHmac('sha256',secret)
  .update(signing).digest('base64url');
const rest=(path,options={})=>fetch(base+'/'+path,{
  ...options,redirect:'manual',
  headers:{...options.headers,Authorization:'Bearer '+jwt},
});
async function get(path){
  const r=await rest(path);
  const data=await r.json().catch(()=>null);
  assert.equal(r.status,200,JSON.stringify({path,data}));
  return data;
}
async function write(action,payload){
  const r=await rest('rpc/counselor_write_report',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_actor_teacher_id:OWNER,p_action:action,p_payload:payload}),
  });
  const data=await r.json().catch(()=>null);
  assert.equal(r.status,200,JSON.stringify({action,data}));
  assert.equal(data?.success,true,JSON.stringify(data));
  return data.data;
}
async function archive(reportSnapshot){
  const snapshot={
    reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:STUDENT,name:'M055 Fiktif'},month:MONTH,
    activityTruncated:false,activities:[],
    journalEntryCounts:{Hadir:0,Izin:0,Sakit:0,Alpa:0},
    counselor:reportSnapshot,
  };
  const hash=snapshotDigest(snapshot);
  const path='student_report_draft_archives?'
    +'on_conflict=student_id,report_month,snapshot_hash'
    +'&select='+encodeURIComponent(
      'id,student_id,report_month,status,snapshot_hash,created_at,snapshot_data');
  const r=await rest(path,{
    method:'POST',headers:{'Content-Type':'application/json',
      Prefer:'resolution=ignore-duplicates,return=representation'},
    body:JSON.stringify({student_id:STUDENT,report_month:MONTH+'-01',
      snapshot_hash:hash,snapshot_data:snapshot,status:'draft'}),
  });
  const data=await r.json().catch(()=>null);
  assert.ok(r.ok,JSON.stringify({status:r.status,data}));
  assert.equal(data?.length,1,JSON.stringify(data));
  return {
    id:data[0].id,studentId:data[0].student_id,
    month:data[0].report_month.slice(0,7),status:data[0].status,
    hash:data[0].snapshot_hash,createdAt:data[0].created_at,
    snapshot:data[0].snapshot_data,
  };
}
const OWNER='10000000-0000-4000-8000-000000000072';
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-06';

test('M-055 PostgREST: immutable old report stays historical across reopen / edit / resubmit',async()=>{
  const created=await write('create',{
    studentId:STUDENT,month:MONTH+'-01',
    behaviorDescription:'M055_FIRST_SUBMITTED',followUpPlan:'M055_FIRST_FOLLOWUP',
  });
  const id=created.id;
  assert.equal(created.status,'draft');
  const submitted=await write('submit',{reportId:id,expectedVersion:1});
  assert.equal(submitted.version,2);
  const old=await archive({id,status:'submitted',version:2,
    behaviorDescription:'M055_FIRST_SUBMITTED',followUpPlan:'M055_FIRST_FOLLOWUP'});
  assert.equal((await checkCounselorArchiveFreshness(old,{rest})).state,'current');

  const withdrawn=await reopenCounselorReportCandidate(OWNER,id,2,
    'm055-reopen-for-correction',{rest});
  assert.equal(withdrawn.status,'created');
  assert.equal(withdrawn.version,3);
  const during=await checkCounselorArchiveFreshness(old,{rest});
  assert.equal(during.state,'withdrawn');
  assert.equal(during.archivedVersion,2);
  assert.equal(during.currentVersion,3);
  assert.equal(during.currentStatus,'draft');

  const edited=await write('edit',{reportId:id,expectedVersion:3,
    behaviorDescription:'M055_CORRECTED_DESCRIPTION',
    followUpPlan:'M055_CORRECTED_FOLLOWUP'});
  assert.equal(edited.version,4);
  // A draft saved DURING correction has no counselor content and must
  // continue to trigger a warning after the final corrected submission.
  const duringCorrection=await archive(null);
  const unsubmitted=await checkCounselorArchiveFreshness(duringCorrection,{rest});
  assert.equal(unsubmitted.state,'withdrawn');

  const final=await write('submit',{reportId:id,expectedVersion:4});
  assert.equal(final.status,'submitted');
  assert.equal(final.version,5);
  const nowOld=await checkCounselorArchiveFreshness(old,{rest});
  assert.equal(nowOld.state,'outdated');
  assert.equal(nowOld.archivedVersion,2);
  assert.equal(nowOld.currentVersion,5);
  const duringAfter=await checkCounselorArchiveFreshness(duringCorrection,{rest});
  assert.equal(duringAfter.state,'outdated');
  assert.equal(duringAfter.archivedVersion,null);
  assert.equal(duringAfter.currentVersion,5);

  const recent=await archive({id,status:'submitted',version:5,
    behaviorDescription:'M055_CORRECTED_DESCRIPTION',
    followUpPlan:'M055_CORRECTED_FOLLOWUP'});
  assert.equal((await checkCounselorArchiveFreshness(recent,{rest})).state,'current');

  const rows=await get('student_report_draft_archives?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01'
    +'&select=id,snapshot_hash,snapshot_data,status&order=created_at.asc');
  assert.equal(rows.length,3);
  for(const row of rows){
    assert.equal(row.snapshot_hash,snapshotDigest(row.snapshot_data));
    assert.equal(row.status,'draft');
  }
  const oldRow=rows.find(row=>row.id===old.id);
  const correctionRow=rows.find(row=>row.id===duringCorrection.id);
  const recentRow=rows.find(row=>row.id===recent.id);
  assert.equal(oldRow.snapshot_data.counselor.version,2);
  assert.equal(oldRow.snapshot_data.counselor.behaviorDescription,
    'M055_FIRST_SUBMITTED');
  assert.equal(correctionRow.snapshot_data.counselor,null);
  assert.equal(recentRow.snapshot_data.counselor.version,5);
  assert.equal(recentRow.snapshot_data.counselor.behaviorDescription,
    'M055_CORRECTED_DESCRIPTION');
  assert.equal(new Set(rows.map(row=>row.snapshot_hash)).size,3,
    'old archive must not be overwritten by a corrected snapshot');

  // A second synthetic student cannot be used as a substitute scope.
  const mismatch={...old,studentId:'20000000-0000-4000-8000-000000000071'};
  await assert.rejects(checkCounselorArchiveFreshness(mismatch,{rest}));
});

test('M-055 anonymous access cannot inspect historical student-report archives',async()=>{
  const r=await fetch(base+'/student_report_draft_archives?select=id');
  assert.ok([401,403,404].includes(r.status),r.status);
});
