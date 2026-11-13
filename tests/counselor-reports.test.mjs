import test from 'node:test';
import assert from 'node:assert/strict';
import { createCounselorSessionToken, counselorSessionCookie } from '../server/api/_lib/counselorSession.js';
import { CounselorReportError, validateCounselorWrite } from '../server/api/_lib/counselorReports.js';
import listHandler from '../server/api/counselor/reports.js';
import editHandler from '../server/api/counselor/reports/[id].js';
import submitHandler from '../server/api/counselor/reports/[id]/submit.js';
import studentsHandler from '../server/api/counselor/students.js';
import { resolveApiRoute } from '../server/api/router.js';

const TEACHER_ID='10000000-0000-4000-8000-000000000001';
const STUDENT_ID='20000000-0000-4000-8000-000000000001';
const REPORT_ID='30000000-0000-4000-8000-000000000001';
const previous={...process.env};
const originalFetch=globalThis.fetch;
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='dummy';
process.env.COUNSELOR_SESSION_SECRET='very-long-test-only-counselor-credential-secret-value';
process.env.COUNSELOR_TEACHER_CODE='counselor-fixture';
process.env.VERCEL_ENV='production';
test.after(()=>{globalThis.fetch=originalFetch;process.env=previous;});

function request(method='GET',body=undefined,query={}) {
  return { method, body, query, url:'/api/counselor/reports',
    headers:{host:'app.example.test','x-forwarded-proto':'https','content-type':'application/json',
      cookie:counselorSessionCookie({headers:{'x-forwarded-proto':'https'}},TEACHER_ID)} };
}
function response() {
  const headers=new Map();
  return { statusCode:200, payload:null,
    setHeader(name,value){headers.set(name.toLowerCase(),value);return this;},
    getHeader(name){return headers.get(name.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(result){this.payload=result;return this;},
  };
}
let captured=[];
function fakeDb({ rpcResult={success:true,data:{id:REPORT_ID,version:1,status:'draft'}}, inactive=false }={}) {
  captured=[];
  globalThis.fetch=async (input, options={})=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/rpc/consume_api_rate_limit')) return {ok:true,status:200,json:async()=>({allowed:true,limit:25,remaining:20})};
    if(url.pathname.endsWith('/teachers')) return {ok:true,status:200,json:async()=>inactive?[]:[{id:TEACHER_ID,code:'counselor-fixture',name:'Konselor'}]};
    if(url.pathname.endsWith('/students')) return {ok:true,status:200,json:async()=>[{id:STUDENT_ID,name:'Dummy',code:'D001',level:'SD',category:'SD'}]};
    if(url.pathname.endsWith('/counselor_reports')) {
      captured.push({path:url.pathname,query:url.searchParams.toString()});
      return {ok:true,status:200,json:async()=>[]};
    }
    if(url.pathname.endsWith('/rpc/counselor_write_report')) {
      captured.push({path:url.pathname,payload:JSON.parse(options.body)});
      return {ok:true,status:200,json:async()=>rpcResult};
    }
    throw new Error('Unexpected DB URL '+url.pathname);
  };
}

test('new dynamic routes resolve without disturbing old routes',()=>{
  for(const path of ['counselor/reports','counselor/students','counselor/reports/'+REPORT_ID,'counselor/reports/'+REPORT_ID+'/submit']) {
    assert.ok(resolveApiRoute(path),path);
  }
  assert.equal(resolveApiRoute('counselor/reports/'+REPORT_ID)?.handler,editHandler);
  assert.equal(resolveApiRoute('counselor/reports/'+REPORT_ID+'/submit')?.handler,submitHandler);
  assert.ok(resolveApiRoute('submit-fasilitas')?.handler);
  assert.ok(resolveApiRoute('journals')?.handler);
});

test('validation rejects invalid student UUID, date, notes, version',()=>{
  for(const value of [
    {studentId:'D001',month:'2026-10',behaviorDescription:'a',followUpPlan:'b'},
    {studentId:STUDENT_ID,month:'2026-13',behaviorDescription:'a',followUpPlan:'b'},
    {studentId:STUDENT_ID,month:'2026-10',behaviorDescription:'x'.repeat(4001),followUpPlan:'b'},
  ]) assert.throws(()=>validateCounselorWrite('create',value),CounselorReportError);
  assert.throws(()=>validateCounselorWrite('edit',{expectedVersion:0,behaviorDescription:'a',followUpPlan:'b'},REPORT_ID),CounselorReportError);
  assert.deepEqual(validateCounselorWrite('submit',{expectedVersion:3},REPORT_ID),{reportId:REPORT_ID,expectedVersion:3});
});

test('M-141 legacy GET reports is retired, including valid historical cookies',async()=>{
  fakeDb();const result=response();await listHandler(request('GET',undefined,{month:'2026-10'}),result);
  assert.equal(result.statusCode,410);assert.equal(result.payload.error.code,'COUNSELOR_LEGACY_RETIRED');assert.equal(captured.length,0);
});

test('M-140 signed legacy counselor cookie cannot create/edit/submit without independent candidate',async()=>{
  fakeDb();
  for(const [handler,method,body,query] of [
    [listHandler,'POST',{studentId:STUDENT_ID,month:'2026-10',behaviorDescription:'a',followUpPlan:'b'},{}],
    [editHandler,'PATCH',{expectedVersion:2,behaviorDescription:'a',followUpPlan:'b'},{id:REPORT_ID}],
    [submitHandler,'POST',{expectedVersion:3},{id:REPORT_ID}],
  ]){
    const result=response();await handler(request(method,body,query),result);
    assert.equal(result.statusCode,503);assert.equal(result.payload.error.code,'COUNSELOR_WRITES_BLOCKED');
  }
  assert.equal(captured.length,0);
});
test('no counselor cookie means no student or report access',async()=>{
  fakeDb();
  const r=request('GET',undefined,{month:'2026-10'});
  delete r.headers.cookie;
  const result=response();
  await listHandler(r,result);
  assert.equal(result.statusCode,410);
  assert.equal(captured.length,0);
  const students=response();
  await studentsHandler(r,students);
  assert.equal(students.statusCode,410);
});

test('foreign Origin blocked from POST even with valid counselor cookie',async()=>{
  fakeDb();
  const r=request('POST',{studentId:STUDENT_ID,month:'2026-10',behaviorDescription:'x',followUpPlan:'y'});
  r.headers.origin='https://hostile.example.test';
  const result=response();
  await listHandler(r,result);
  assert.equal(result.statusCode,503);
  assert.equal(captured.length,0);
});

test('inactive counselor cannot read reports',async()=>{
  fakeDb({inactive:true});
  const result=response();
  await listHandler(request('GET',undefined,{month:'2026-10'}),result);
  assert.equal(result.statusCode,410);
  assert.equal(captured.length,0);
});

