import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminSessionToken } from '../server/api/_lib/adminSession.js';
import { createAcademicToken } from '../server/api/_lib/academicAuth.js';
import { createCounselorSessionToken } from '../server/api/_lib/counselorSession.js';
import { validateReviewInput, AdminCounselorError } from '../server/api/_lib/adminCounselorReports.js';
import listHandler from '../server/api/admin/counselor-reports.js';
import reviewHandler from '../server/api/admin/counselor-reports/[id]/review.js';
import { resolveApiRoute } from '../server/api/router.js';

const REPORT = '30000000-0000-4000-8000-000000000006';
const STUDENT = '20000000-0000-4000-8000-000000000006';
const TEACHER = '10000000-0000-4000-8000-000000000006';
const originalEnv = {...process.env};
const originalFetch = globalThis.fetch;
process.env.SUPABASE_URL = 'https://db.example.test';
process.env.SUPABASE_SECRET_KEY = 'ci-fake-only';
process.env.ADMIN_SESSION_SECRET = 'admin-review-unit-test-0123456789-abcdef';
process.env.ACADEMIC_ADMIN_SESSION_SECRET = 'test-only-academic-second-session-secret-abcdefghij';
process.env.COUNSELOR_SESSION_SECRET = 'counselor-review-unit-test-0123456789-abcdef';
process.env.COUNSELOR_TEACHER_CODE = 'counselor-fixture';
test.after(() => { globalThis.fetch = originalFetch; process.env = originalEnv; });

function request(method='GET', body, query={}, admin=true) {
  const adminToken=createAdminSessionToken();
  return {
    method, body, query, url:'/api/admin/counselor-reports',
    headers:{
      host:'app.example.test', 'x-forwarded-proto':'https',
      'content-type':'application/json',
      ...(admin ? {cookie:'jg_admin_session='+adminToken+'; jg_academic_session='+createAcademicToken(Date.now(),adminToken)} : {}),
    },
  };
}
function response() {
  const headers = new Map();
  return {
    statusCode:200, payload:null,
    setHeader(name,value){headers.set(name.toLowerCase(),value);return this;},
    getHeader(name){return headers.get(name.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(value){this.payload=value;return this;},
  };
}
let calls;
function stubDb({ rpc = {success:true,data:{id:REPORT,status:'verified',version:4}}, limiterDown = false } = {}) {
  calls = [];
  globalThis.fetch = async (input, options={}) => {
    const url=new URL(input);
    const path=url.pathname;
    calls.push({path,search:url.search,options});
    if (path.endsWith('/rpc/consume_api_rate_limit')) {
      if (limiterDown) throw new Error('rate limit not available');
      return {ok:true,status:200,json:async()=>({allowed:true,limit:30,remaining:20})};
    }
    if (path.endsWith('/counselor_reports')) {
      return {ok:true,status:200,json:async()=>[{
        id:REPORT,student_id:STUDENT,counselor_teacher_id:TEACHER,
        report_month:'2026-10-01',status:'submitted',version:3,
        behavior_description:'Aktif belajar',follow_up_plan:'Latih komunikasi',
        revision_note:'',updated_at:'2026-10-22T00:00:00Z',verified_at:null,
      }]};
    }
    if (path.endsWith('/students')) return {ok:true,status:200,json:async()=>[{id:STUDENT,name:'Siswa Fiktif',level:'SD',code:'DEMO-01'}]};
    if (path.endsWith('/teachers')) return {ok:true,status:200,json:async()=>[{id:TEACHER,name:'Konselor Fiktif'}]};
    if (path.endsWith('/rpc/admin_review_counselor_report')) return {ok:true,status:200,json:async()=>rpc};
    throw new Error('Unexpected URL '+path);
  };
}

test('review route exists and legacy admin/journal routes still resolve',()=>{
  assert.equal(resolveApiRoute('admin/counselor-reports')?.handler,listHandler);
  assert.equal(resolveApiRoute('admin/counselor-reports/'+REPORT+'/review')?.handler,reviewHandler);
  for (const path of ['admin/recap','admin/teachers','journals','submit-fasilitas','counselor/reports']) {
    assert.ok(resolveApiRoute(path)?.handler,path);
  }
});

test('invalid review ID, action, version or reason rejected',()=>{
  for(const [id,body] of [
    ['invalid',{action:'verify',expectedVersion:3}],
    [REPORT,{action:'erase',expectedVersion:3}],
    [REPORT,{action:'verify',expectedVersion:0}],
    [REPORT,{action:'request_revision',expectedVersion:3,revisionNote:'   '}],
    [REPORT,{action:'request_revision',expectedVersion:3,revisionNote:'x'.repeat(2001)}],
  ]) {
    assert.throws(()=>validateReviewInput(id,body),AdminCounselorError);
  }
  assert.deepEqual(validateReviewInput(REPORT,{
    action:'request_revision',expectedVersion:3,revisionNote:'  Kurang detail  ',
  }),{reportId:REPORT,action:'request_revision',expectedVersion:3,revisionNote:'Kurang detail'});
});

test('admin list excludes draft records and enriches only linked IDs',async()=>{
  stubDb();
  const res=response();
  await listHandler(request('GET',undefined,{month:'2026-10',status:'all'}),res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.reports[0].studentName,'Siswa Fiktif');
  assert.equal(res.payload.reports[0].counselorName,'Konselor Fiktif');
  const listing=calls.find(c=>c.path.endsWith('/counselor_reports'));
  assert.match(listing.search,/status=in/);
  assert.doesNotMatch(listing.search,/draft/);
});

test('counselor cookie cannot access admin list or review API',async()=>{
  stubDb();
  const req=request('GET',undefined,{month:'2026-10'},false);
  req.headers.cookie='jg_counselor_session='+createCounselorSessionToken(TEACHER);
  const res=response();
  await listHandler(req,res);
  assert.equal(res.statusCode,401);
  const review=response();
  await reviewHandler(request('POST',{action:'verify',expectedVersion:3},{id:REPORT},false),review);
  assert.equal(review.statusCode,401);
  assert.equal(calls.length,0);
});

test('admin cookie required for every review decision',async()=>{
  stubDb();
  const res=response();
  await reviewHandler(request('POST',{action:'verify',expectedVersion:3},{id:REPORT},false),res);
  assert.equal(res.statusCode,401);
  assert.equal(calls.length,0);
});

test('M-140 legacy review is permanently retired even for valid admin, both decisions and stale version',async()=>{
  stubDb();
  for(const body of [{action:'verify',expectedVersion:3,actor:'spoofed'},
    {action:'request_revision',expectedVersion:3,revisionNote:'Tambahkan observasi'},
    {action:'verify',expectedVersion:1}]){
    const res=response();await reviewHandler(request('POST',body,{id:REPORT}),res);
    assert.equal(res.statusCode,410);assert.equal(res.payload.error.code,'COUNSELOR_REVIEW_RETIRED');
  }
  assert.equal(calls.length,0);
});
test('admin report access fails closed if distributed rate limiter is down',async()=>{
  stubDb({limiterDown:true});
  const warn=console.warn;
  console.warn=()=>{};
  try {
    const res=response();
    await listHandler(request('GET',undefined,{month:'2026-10'}),res);
    assert.equal(res.statusCode,503);
    assert.equal(res.payload.error.code,'RATE_LIMIT_UNAVAILABLE');
  } finally { console.warn=warn; }
});

test('invalid month rejected before sensitive database read',async()=>{
  stubDb();
  const res=response();
  await listHandler(request('GET',undefined,{month:'2026-99'}),res);
  assert.equal(res.statusCode,422);
  assert.equal(calls.filter(x=>!x.path.endsWith('/rpc/consume_api_rate_limit')).length,0);
});
