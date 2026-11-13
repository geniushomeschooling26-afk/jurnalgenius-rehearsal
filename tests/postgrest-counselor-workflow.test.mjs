import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildSubmittedCounselorQuery } from '../server/api/_lib/studentMonthlyPreview.js';

// The integration suite exercises the exact SQL RPCs used behind the server APIs,
// against synthetic data in disposable Postgres + PostgREST only.
const origin=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||secret.length<32)
  throw new Error('POSTGREST_TEST_ENV_MUST_BE_LOCAL');
const TEACHER='10000000-0000-4000-8000-000000000072';
const WRONG_TEACHER='10000000-0000-4000-8000-000000000071';
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-11';
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const time=Math.floor(Date.now()/1000);
const payload=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:time,exp:time+600});
const token=payload+'.'+crypto.createHmac('sha256',secret).update(payload).digest('base64url');
async function request(route,method='GET',data,authenticated=true){
  const res=await fetch(origin+'/'+route,{
    method,redirect:'manual',
    headers:{Accept:'application/json',
      ...(data?{'Content-Type':'application/json'}:{}),
      ...(authenticated?{Authorization:'Bearer '+token}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:res.status,data:await res.json().catch(()=>null)};
}
function write(action,value,actor=TEACHER){
  return request('rpc/counselor_write_report','POST',{
    p_actor_teacher_id:actor,p_action:action,p_payload:value,
  });
}
function review(reportId,action,expectedVersion,revisionNote=''){
  return request('rpc/admin_review_counselor_report','POST',{
    p_report_id:reportId,p_action:action,p_expected_version:expectedVersion,
    p_revision_note:revisionNote,
  });
}
test('M-053 counselor submission is available in parent draft before optional legacy review',async()=>{
  const start=await request(buildSubmittedCounselorQuery(STUDENT,MONTH));
  assert.equal(start.status,200,JSON.stringify(start));
  assert.deepEqual(start.data,[]);
  const created=await write('create',{
    studentId:STUDENT,month:MONTH+'-01',behaviorDescription:'',followUpPlan:'',
  });
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.data?.success,true);
  const id=created.data.data.id;
  assert.equal(created.data.data.version,1);
  assert.equal(created.data.data.status,'draft');

  const empty=await write('submit',{reportId:id,expectedVersion:1});
  assert.equal(empty.data.code,'REQUIRED_NOTES_MISSING');
  const outsider=await write('edit',{
    reportId:id,expectedVersion:1,behaviorDescription:'Bukan pemilik',followUpPlan:'Tidak boleh',
  },WRONG_TEACHER);
  assert.equal(outsider.data.code,'REPORT_NOT_FOUND');
  const draft=await write('edit',{
    reportId:id,expectedVersion:1,behaviorDescription:'Pengamatan awal M011',
    followUpPlan:'Latihan awal M011',
  });
  assert.equal(draft.data.success,true);
  assert.equal(draft.data.data.version,2);
  const conflict=await write('edit',{
    reportId:id,expectedVersion:1,behaviorDescription:'Stale',
    followUpPlan:'Stale',
  });
  assert.equal(conflict.data.code,'VERSION_CONFLICT');

  const submitted=await write('submit',{reportId:id,expectedVersion:2});
  assert.equal(submitted.data.success,true);
  assert.equal(submitted.data.data.status,'submitted');
  assert.equal(submitted.data.data.version,3);
  const autoIncluded=await request(buildSubmittedCounselorQuery(STUDENT,MONTH));
  assert.equal(autoIncluded.status,200);
  assert.equal(autoIncluded.data.length,1);
  assert.equal(autoIncluded.data[0].status,'submitted');
  assert.equal(autoIncluded.data[0].id,id);
  assert.equal(autoIncluded.data[0].behavior_description,'Pengamatan awal M011');

  const badRevision=await review(id,'request_revision',3,'');
  assert.equal(badRevision.data.code,'REVISION_NOTE_REQUIRED');
  const revision=await review(id,'request_revision',3,'Jelaskan kondisi saat kegiatan berlangsung.');
  assert.equal(revision.data.success,true);
  assert.equal(revision.data.data.status,'revision_requested');
  assert.equal(revision.data.data.version,4);
  const notYet=await review(id,'verify',4);
  assert.equal(notYet.data.code,'REPORT_NOT_SUBMITTED');
  const beforeVerified=await request(buildSubmittedCounselorQuery(STUDENT,MONTH));
  assert.deepEqual(beforeVerified.data,[]);

  const revised=await write('edit',{
    reportId:id,expectedVersion:4,
    behaviorDescription:'Perilaku setelah perbaikan M011',
    followUpPlan:'Saran sudah ditinjau M011',
  });
  assert.equal(revised.data.success,true);
  assert.equal(revised.data.data.version,5);
  const resent=await write('submit',{reportId:id,expectedVersion:5});
  assert.equal(resent.data.success,true);
  assert.equal(resent.data.data.version,6);
  const reincluded=await request(buildSubmittedCounselorQuery(STUDENT,MONTH));
  assert.equal(reincluded.data.length,1);
  assert.equal(reincluded.data[0].status,'submitted');
  assert.equal(reincluded.data[0].behavior_description,'Perilaku setelah perbaikan M011');
  const staleReview=await review(id,'verify',5);
  assert.equal(staleReview.data.code,'VERSION_CONFLICT');
  const verified=await review(id,'verify',6);
  assert.equal(verified.data.success,true);
  assert.equal(verified.data.data.status,'verified');
  assert.equal(verified.data.data.version,7);

  const published=await request(buildSubmittedCounselorQuery(STUDENT,MONTH));
  assert.equal(published.status,200);
  assert.equal(published.data.length,1);
  assert.equal(published.data[0].id,id);
  assert.equal(published.data[0].behavior_description,'Perilaku setelah perbaikan M011');
  assert.equal(published.data[0].follow_up_plan,'Saran sudah ditinjau M011');

  const repeat=await review(id,'request_revision',7,'Review ulang');
  assert.equal(repeat.data.code,'REPORT_NOT_SUBMITTED');
  const second=await write('create',{
    studentId:STUDENT,month:MONTH+'-01',
    behaviorDescription:'Duplikat',followUpPlan:'Duplikat',
  });
  assert.equal(second.data.code,'REPORT_ALREADY_EXISTS');

  const eventQuery='counselor_report_events?report_id=eq.'+id+
    '&select='+encodeURIComponent('action,actor_role,report_version')+
    '&order='+encodeURIComponent('report_version.asc');
  const events=await request(eventQuery);
  assert.equal(events.status,200,JSON.stringify(events));
  assert.deepEqual(events.data.map(x=>x.action),[
    'created','edited','submitted','revision_requested',
    'edited','submitted','verified',
  ]);
  assert.deepEqual(events.data.map(x=>x.report_version),[1,2,3,4,5,6,7]);
  assert.deepEqual(events.data.map(x=>x.actor_role),[
    'counselor','counselor','counselor','academic_admin',
    'counselor','counselor','academic_admin',
  ]);
});
test('anonymous clients cannot execute counselor or academic review RPCs',async()=>{
  const a=await request('rpc/counselor_write_report','POST',{
    p_actor_teacher_id:TEACHER,p_action:'create',
    p_payload:{studentId:STUDENT,month:'2026-12-01',behaviorDescription:'x',followUpPlan:'y'},
  },false);
  const b=await request('rpc/admin_review_counselor_report','POST',{
    p_report_id:'50000000-0000-4000-8000-000000000071',
    p_action:'verify',p_expected_version:1,p_revision_note:'',
  },false);
  assert.ok([401,403,404].includes(a.status),'Counselor RPC anonymous '+a.status);
  assert.ok([401,403,404].includes(b.status),'Admin RPC anonymous '+b.status);
});
