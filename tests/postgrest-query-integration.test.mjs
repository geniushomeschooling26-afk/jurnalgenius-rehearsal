import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildStudentActivitiesQuery, buildSubmittedCounselorQuery } from '../server/api/_lib/studentMonthlyPreview.js';

// Real local PostgREST with isolated PostgreSQL fixture. Not production/staging.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!base.startsWith('http://127.0.0.1:')||secret.length<32)
  throw new Error('POSTGREST_INTEGRATION_TEST_ENV_INVALID');
const studentA='20000000-0000-4000-8000-000000000071';
const studentB='20000000-0000-4000-8000-000000000072';
const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const encoded=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:now,exp:now+1800});
const signature=crypto.createHmac('sha256',secret).update(encoded).digest('base64url');
const token=encoded+'.'+signature;

async function get(path,authorized=true) {
  const res=await fetch(base+'/'+path,{
    method:'GET',redirect:'manual',
    headers:{Accept:'application/json', ...(authorized?{Authorization:'Bearer '+token}:{})},
  });
  const body=await res.json().catch(()=>null);
  return {status:res.status,body};
}
test('production KBM query joins through real PostgREST and excludes other students/months',async()=>{
  const query=buildStudentActivitiesQuery(studentA,'2026-10',50,0);
  const res=await get(query);
  assert.equal(res.status,200,JSON.stringify(res.body));
  assert.equal(res.body.length,2);
  const materials=new Set(res.body.map(row=>row.journals?.material));
  assert.deepEqual([...materials].sort(),['Fotosintesis M010','Pecahan M010']);
  assert.ok(res.body.every(row=>row.student_id===studentA));
  assert.ok(res.body.every(row=>row.journals?.teachers?.name==='Pengajar M010'));
  assert.deepEqual(new Set(res.body.map(row=>row.journals?.subjects?.name)),
    new Set(['Matematika M010','IPA M010']));
  assert.deepEqual(new Set(res.body.map(row=>row.attendance)),new Set(['Hadir','Izin']));
});
test('production KBM query uses exact month boundary including December rollover',async()=>{
  const sep=await get(buildStudentActivitiesQuery(studentA,'2026-09',50,0));
  assert.equal(sep.status,200);
  assert.equal(sep.body.length,1);
  assert.equal(sep.body[0].journals.journal_date,'2026-09-30');
  const nov=await get(buildStudentActivitiesQuery(studentA,'2026-11',50,0));
  assert.equal(nov.status,200);
  assert.equal(nov.body.length,1);
  assert.equal(nov.body[0].journals.journal_date,'2026-11-01');
  const dec=await get(buildStudentActivitiesQuery(studentA,'2026-12',50,0));
  assert.equal(dec.status,200);
  assert.deepEqual(dec.body,[]);
});
test('pagination with stable journal student ID cannot mix sibling/student rows',async()=>{
  const one=await get(buildStudentActivitiesQuery(studentA,'2026-10',1,0));
  const two=await get(buildStudentActivitiesQuery(studentA,'2026-10',1,1));
  const outsider=await get(buildStudentActivitiesQuery(studentB,'2026-10',50,0));
  assert.equal(one.status,200);assert.equal(two.status,200);assert.equal(outsider.status,200);
  assert.equal(one.body.length,1);
  assert.equal(two.body.length,1);
  assert.notEqual(one.body[0].id,two.body[0].id);
  assert.equal(outsider.body.length,1);
  assert.equal(outsider.body[0].student_id,studentB);
  assert.ok(!JSON.stringify(outsider.body).includes('Observasi terverifikasi'));
});
test('M-053 only submitted or historical verified counselor entries for student/month are included',async()=>{
  const a=await get(buildSubmittedCounselorQuery(studentA,'2026-10'));
  const b=await get(buildSubmittedCounselorQuery(studentB,'2026-10'));
  const prior=await get(buildSubmittedCounselorQuery(studentA,'2026-09'));
  assert.equal(a.status,200,JSON.stringify(a.body));
  assert.equal(a.body.length,1);
  assert.equal(a.body[0].status,'verified');
  assert.equal(a.body[0].behavior_description,'Observasi terverifikasi M010');
  assert.deepEqual(b.body,[]);
  assert.equal(prior.body.length,1);
  assert.equal(prior.body[0].behavior_description,'September M010');
});
test('PostgREST denies unauthenticated access to counseling and guardian data',async()=>{
  for(const path of [
    'counselor_reports?select=id&limit=1',
    'student_academic_profiles?select=student_id&limit=1',
    'student_monthly_attitudes?select=id&limit=1',
    'student_report_draft_archives?select=id&limit=1',
  ]){
    const {status}=await get(path,false);
    assert.ok([401,403,404].includes(status),'Unprotected '+path+': '+status);
  }
});
