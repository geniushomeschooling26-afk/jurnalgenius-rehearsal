import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminSessionToken} from '../server/api/_lib/adminSession.js';
import {createAcademicToken} from '../server/api/_lib/academicAuth.js';
import {snapshotDigest} from '../server/api/_lib/studentReportDraftArchives.js';
import readHandler from '../server/api/admin/report-draft-archives/[id].js';

const ARCHIVE='49000000-0000-4000-8000-000000000001';
const STUDENT='20000000-0000-4000-8000-000000000071';
const REPORT='50000000-0000-4000-8000-000000000071';
const originalEnv={...process.env},originalFetch=globalThis.fetch;
process.env.ADMIN_SESSION_SECRET='m055-admin-cookie-secret-testing-only-0123456789';
process.env.ACADEMIC_ADMIN_SESSION_SECRET='m055-academic-cookie-secret-testing-only-0123456789';
process.env.SUPABASE_URL='https://m055-db.example.test';
process.env.SUPABASE_SECRET_KEY='ci-fake-secret-only';
test.after(()=>{process.env=originalEnv;globalThis.fetch=originalFetch;});
const source={
  reportType:'internal_preview',finalized:false,issuable:false,
  student:{id:STUDENT,name:'M055 Student'},month:'2026-08',
  activityTruncated:false,activities:[],journalEntryCounts:{Hadir:0,Izin:0,Sakit:0,Alpa:0},
  counselor:{
    id:REPORT,status:'submitted',version:2,
    behaviorDescription:'M055_TEST_PERSONAL_NOTE_MUST_NOT_BE_SENT',
    followUpPlan:'M055_TEST_PRIVATE_PLAN_MUST_NOT_BE_SENT',
  },
};
function request(auth=true,checkFreshness='1'){
  const token=createAdminSessionToken();
  return {method:'GET',url:'/api/admin/report-draft-archives/'+ARCHIVE,
    query:{id:ARCHIVE,...(checkFreshness===null?{}:{checkFreshness})},
    headers:{host:'app.example.test','x-forwarded-proto':'https',
      ...(auth?{cookie:'jg_admin_session='+token
        +'; jg_academic_session='+createAcademicToken(Date.now(),token)}:{})},
  };
}
function response(){
  const h=new Map();
  return {statusCode:200,payload:null,
    setHeader(name,value){h.set(name.toLowerCase(),value);return this;},
    getHeader(name){return h.get(name.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(data){this.payload=data;return this;},
  };
}
function fakeDb({status='draft',version=3,wrongStudent=false,tamper=false,down=false}={}){
  const calls=[];
  globalThis.fetch=async input=>{
    const url=new URL(input);
    calls.push(url);
    if(url.pathname.endsWith('/rpc/consume_api_rate_limit'))
      return {ok:true,status:200,json:async()=>({allowed:true,remaining:50})};
    if(url.pathname.endsWith('/student_report_draft_archives')){
      return {ok:true,status:200,json:async()=>[{
        id:ARCHIVE,student_id:STUDENT,report_month:'2026-08-01',
        snapshot_hash:tamper?'f'.repeat(64):snapshotDigest(source),
        snapshot_data:source,status:'draft',created_at:'2026-10-27T00:00:00Z',
      }]};
    }
    if(url.pathname.endsWith('/counselor_reports')){
      if(down)throw Error('Offline');
      return {ok:true,status:200,json:async()=>[{
        id:REPORT,student_id:wrongStudent?'20000000-0000-4000-8000-000000000072':STUDENT,
        report_month:'2026-08-01',status,version,
      }]};
    }
    throw Error('Unexpected external call '+url.pathname);
  };
  return calls;
}
test('M-055 unauthenticated readers cannot check or infer archived counselor revision',async()=>{
  const calls=fakeDb();
  const res=response();
  await readHandler(request(false),res);
  assert.equal(res.statusCode,401);
  assert.equal(calls.length,0);
});
test('M-055 legacy read still returns original immutable snapshot',async()=>{
  const calls=fakeDb();
  const res=response();
  await readHandler(request(true,null),res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.archive.snapshot.counselor.version,2);
  assert.equal(calls.filter(u=>u.pathname.endsWith('/counselor_reports')).length,0);
});
test('M-055 scoped check reports withdrawn version without transmitting any archived counselor text',async()=>{
  const calls=fakeDb();
  const res=response();
  await readHandler(request(),res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.success,true);
  assert.equal(res.payload.archive.id,ARCHIVE);
  assert.equal(res.payload.archive.studentId,STUDENT);
  assert.equal(res.payload.archive.snapshot,undefined);
  assert.deepEqual(res.payload.counselorCurrency,{
    state:'withdrawn',archivedVersion:2,currentVersion:3,currentStatus:'draft',
  });
  assert.equal(JSON.stringify(res.payload).includes('M055_TEST_PERSONAL_NOTE'),false);
  assert.equal(JSON.stringify(res.payload).includes('M055_TEST_PRIVATE_PLAN'),false);
  const query=calls.find(u=>u.pathname.endsWith('/counselor_reports')).searchParams;
  assert.equal(query.get('student_id'),'eq.'+STUDENT);
  assert.equal(query.get('report_month'),'eq.2026-08-01');
  assert.ok(!query.get('select').includes('behavior_description'));
});
test('M-055 rejects malformed query and tampered/swap/no-database freshness without PII',async()=>{
  let calls=fakeDb();
  let res=response();
  await readHandler(request(true,'0'),res);
  assert.equal(res.statusCode,422);
  assert.equal(calls.length,0);
  for(const options of [{wrongStudent:true},{tamper:true},{down:true}]){
    calls=fakeDb(options);
    res=response();
    const warn=console.warn;console.warn=()=>{};
    try{await readHandler(request(),res);}
    finally{console.warn=warn;}
    assert.equal(res.statusCode,503);
    assert.equal(JSON.stringify(res.payload).includes('M055_TEST_PERSONAL_NOTE'),false);
    assert.equal(res.payload.success,false);
    if(options.tamper)
      assert.equal(calls.filter(u=>u.pathname.endsWith('/counselor_reports')).length,0);
  }
});
