import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminSessionToken } from '../server/api/_lib/adminSession.js';
import { createAcademicToken } from '../server/api/_lib/academicAuth.js';
import { buildMonthlyStudentPreview, getMonthlyStudentPreview } from '../server/api/_lib/studentMonthlyPreview.js';
import previewHandler from '../server/api/admin/student-report-preview.js';
import { resolveApiRoute } from '../server/api/router.js';

const STUDENT = '20000000-0000-4000-8000-000000000014';
const oldEnv = { ...process.env };
const oldFetch = globalThis.fetch;
process.env.ADMIN_SESSION_SECRET = 'test-only-admin-preview-secret-0123456789';
process.env.ACADEMIC_ADMIN_SESSION_SECRET = 'test-only-academic-second-session-secret-abcdefghij';
process.env.SUPABASE_URL = 'https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY = 'test-only';
test.after(() => { process.env = oldEnv; globalThis.fetch = oldFetch; });

const calls = [];
const sample = {
  id: 'record1', attendance: 'Hadir', score: 93,
  academic_note: 'Sesuai target', attitude_note: 'Aktif',
  journals: {
    id: 'journal1', journal_date: '2026-10-08', material: 'Pecahan',
    teachers: { name: 'Guru Uji' }, subjects: { name: 'Matematika' },
  },
};
function fakeDb({ counselorStatus = 'submitted', noStudent = false } = {}) {
  calls.length = 0;
  globalThis.fetch = async urlString => {
    const url = new URL(urlString);
    calls.push(url);
    let rows = [];
    if (url.pathname.endsWith('/rpc/consume_api_rate_limit'))
      return { ok:true, json:async()=>({allowed:true,remaining:59}) };
    if (url.pathname.endsWith('/students'))
      rows = noStudent ? [] : [{ id:STUDENT, name:'Siswa Fiktif', code:'TEST', level:'SD', category:'SD', is_active:true }];
    if (url.pathname.endsWith('/student_academic_profiles'))
      rows = [{ nis:'FIKTIF', class_name:'5', guardian_name:'Wali Fiktif' }];
    if (url.pathname.endsWith('/student_monthly_attitudes'))
      rows = [{ kerajinan:'B' }];
    if (url.pathname.endsWith('/counselor_reports'))
      rows = counselorStatus ? [{ id:'report1', behavior_description:'Baik', follow_up_plan:'Latihan', status:counselorStatus }] : [];
    if (url.pathname.endsWith('/journal_students'))
      rows = Number(url.searchParams.get('offset')||0)===0 ? [sample] : [];
    return { ok:true, status:200, json:async()=>rows };
  };
}
function request(authenticated = true, query = { studentId: STUDENT, month:'2026-10' }) {
  const admin=createAdminSessionToken();
  return {method:'GET',query,headers:{host:'app.test','x-forwarded-proto':'https',
    ...(authenticated ? {cookie:'jg_admin_session='+admin+'; jg_academic_session='+createAcademicToken(Date.now(),admin)} : {})}};
}
function response() {
  return {statusCode:200, payload:null,
    setHeader(){return this;}, status(n){this.statusCode=n;return this;},
    json(v){this.payload=v;return this;}};
}
test('preview route exists, journal and IFP stay registered', () => {
  assert.equal(resolveApiRoute('admin/student-report-preview')?.handler,previewHandler);
  assert.ok(resolveApiRoute('journals')?.handler);
  assert.ok(resolveApiRoute('submit-fasilitas')?.handler);
});
test('unauthorized cannot access preview', async () => {
  fakeDb();
  const res=response();await previewHandler(request(false),res);
  assert.equal(res.statusCode,401);
  assert.equal(calls.length,0);
});
test('preview filters a single student and reporting month', async () => {
  fakeDb();
  const res=response();await previewHandler(request(),res);
  assert.equal(res.statusCode,200);
  const data=res.payload.preview;
  assert.equal(data.finalized,false);
  assert.equal(data.issuable,false);
  assert.equal(data.activities.length,1);
  assert.equal(data.activities[0].session,null);
  assert.equal(data.journalEntryCounts.Hadir,1);
  assert.equal(data.journalEntryCounts.Alpa,0);
  const url=calls.find(x=>x.pathname.endsWith('/journal_students'));
  assert.equal(url.searchParams.get('student_id'),'eq.'+STUDENT);
  assert.deepEqual(url.searchParams.getAll('journals.journal_date'),['gte.2026-10-01','lt.2026-11-01']);
  assert.equal(calls.find(x=>x.pathname.endsWith('/counselor_reports')).searchParams.get('status'),'in.(submitted,verified)');
  assert.equal(data.counselor.status,'submitted');
});
test('December upper bound rolls to the next calendar year', async () => {
  fakeDb();
  await getMonthlyStudentPreview(STUDENT,'2026-12');
  const url=calls.find(x=>x.pathname.endsWith('/journal_students'));
  assert.deepEqual(url.searchParams.getAll('journals.journal_date'),['gte.2026-12-01','lt.2027-01-01']);
});
test('M-053 counselor drafts and revision requests never enter parent drafts',async()=>{
  for(const counselorStatus of ['draft','revision_requested',null]){
    fakeDb({counselorStatus});
    const report=await getMonthlyStudentPreview(STUDENT,'2026-10');
    assert.equal(report.counselor,null);
    assert.ok(report.missing.includes('Belum ada laporan konselor yang dikirim'));
  }
});
test('M-053 legacy verified counselor notes remain included',async()=>{
  fakeDb({counselorStatus:'verified'});
  const report=await getMonthlyStudentPreview(STUDENT,'2026-10');
  assert.equal(report.counselor?.status,'verified');
  assert.equal(report.counselor?.behaviorDescription,'Baik');
});
test('no student yields 404', async () => {
  fakeDb({noStudent:true});
  const res=response();await previewHandler(request(),res);
  assert.equal(res.statusCode,404);
});
test('missing values are not fabricated', () => {
  const report=buildMonthlyStudentPreview({
    student:{id:STUDENT,name:'Demo',level:'SD',category:'SD'},
    month:'2026-10',profile:{},attitudes:{},counselor:null,
    activity:{rows:[],truncated:false},
  });
  assert.equal(report.activities.length,0);
  assert.equal(report.journalEntryCounts.Alpa,0);
  assert.ok(report.missing.includes('NIS belum diisi'));
  assert.equal(report.issuable,false);
});
