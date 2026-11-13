import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAdminSessionToken} from '../server/api/_lib/adminSession.js';
import {createAcademicToken} from '../server/api/_lib/academicAuth.js';
import {makeAcademicActionEvent,logAcademicAction} from '../server/api/_lib/academicActionAudit.js';
import profileHandler from '../server/api/admin/student-profiles/[id].js';
import attitudesHandler from '../server/api/admin/student-attitudes.js';
import reviewHandler from '../server/api/admin/counselor-reports/[id]/review.js';

const priorEnv={...process.env},priorFetch=globalThis.fetch,priorInfo=console.info;
process.env.ADMIN_SESSION_SECRET='m041-admin-unit-secret-0123456789abcdef';
process.env.ACADEMIC_ADMIN_SESSION_SECRET='m041-academic-unit-secret-0123456789abcdef';
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='synthetic-unit-only';
test.after(()=>{process.env=priorEnv;globalThis.fetch=priorFetch;console.info=priorInfo;});
const STUDENT='20000000-0000-4000-8000-000000000041';
const REPORT='30000000-0000-4000-8000-000000000041';
const SECRET='DEMO-PRIVATE-REPORT-NOTE-NOT-FOR-LOGGING';
function authReq(method='PUT',body={},query={id:STUDENT,studentId:STUDENT,month:'2026-10'}){
  const admin=createAdminSessionToken();
  return {method,body,query,url:'/api/private/'+STUDENT,
    headers:{host:'app.example.test','x-forwarded-proto':'https',
      'content-type':'application/json',
      'x-request-id':'m041-test-request',
      cookie:'jg_admin_session='+admin+'; jg_academic_session='+createAcademicToken(Date.now(),admin)}};
}
function response(){
  const headers=new Map();
  return {statusCode:200,payload:null,
    setHeader(k,v){headers.set(k.toLowerCase(),v);return this;},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.payload=v;return this;},
  };
}
const profile={
  expectedVersion:0,nis:'DEMO-NIS',className:'5',birthPlace:'',birthDate:'',
  program:'Reguler',guardianName:'Wali Fiktif',guardianPhone:'',
  guardianAddress:SECRET,registeredOn:'',
};
const grades={
  expectedVersion:0,kerajinan:'B',kesopanan:'',kedisiplinan:'A',
  tanggungJawab:'',toleransi:'',komunikasi:'B',
};
function fakeDb({conflict=false}={}){
  const paths=[];
  globalThis.fetch=async input=>{
    const url=new URL(input),path=url.pathname;
    paths.push(path);
    if(path.endsWith('/rpc/consume_api_rate_limit'))
      return {ok:true,status:200,json:async()=>({allowed:true,remaining:10})};
    if(path.endsWith('/rpc/admin_review_counselor_report'))
      return {ok:true,status:200,json:async()=>conflict
        ?{success:false,code:'VERSION_CONFLICT'}
        :{success:true,data:{id:REPORT,status:'verified',version:4}}};
    if(path.endsWith('/rpc/admin_save_student_academic_profile')
       ||path.endsWith('/rpc/admin_save_monthly_attitudes'))
      return {ok:true,status:200,json:async()=>conflict
        ?{success:false,code:'VERSION_CONFLICT'}
        :{success:true,version:1}};
    if(path.endsWith('/students'))
      return {ok:true,status:200,json:async()=>[{id:STUDENT}]};
    if(path.endsWith('/student_academic_profiles')||path.endsWith('/student_monthly_attitudes'))
      return {ok:true,status:200,json:async()=>[]};
    throw new Error('Unexpected DB query '+path);
  };
  return paths;
}

test('M-041 pseudonym stays stable per admin login but changes on new login',()=>{
  const req=authReq();
  const context={requestId:'m041-test-request'};
  const first=makeAcademicActionEvent(req,context,'draft_snapshot_create','success',{
    studentName:SECRET,studentId:STUDENT,hash:SECRET,cookie:req.headers.cookie,
  });
  const second=makeAcademicActionEvent(req,context,'draft_export','success',{
    format:'pdf',guardianAddress:SECRET,
  });
  const third=makeAcademicActionEvent(authReq(),context,'draft_snapshot_create','success');
  assert.equal(first.loginRef,second.loginRef);
  assert.notEqual(first.loginRef,third.loginRef);
  assert.match(first.loginRef,/^[a-f0-9]{24}$/);
  assert.equal(first.action,'draft_snapshot_create');
  assert.equal(second.format,'pdf');
  assert.equal(first.schema,'jg.academic-action.v1');
  assert.equal(first.requestId,'m041-test-request');
  for(const value of [first,second]){
    const json=JSON.stringify(value);
    for(const forbidden of [SECRET,STUDENT,req.headers.cookie,'guardianName','studentName','studentId','snapshot_data'])
      assert.ok(!json.includes(forbidden),'audit telemetry leaked '+forbidden);
  }
  assert.deepEqual(Object.keys(second).sort(),[
    'action','format','loginRef','outcome','requestId','schema','timestamp',
  ]);
});

test('M-041 event allowlist rejects invalid/forged actions and unauthorized sessions',()=>{
  const req=authReq(),ctx={requestId:'m041-test-request'};
  for(const [action,result] of [
    ['read_all_student_notes','success'],['draft_export','invalid'],
    [SECRET,'success'],
  ])assert.throws(()=>makeAcademicActionEvent(req,ctx,action,result));
  assert.equal(makeAcademicActionEvent(req,ctx,'draft_export','success',{
    format:'html',cookie:SECRET,
  }).format,undefined);
  assert.equal(makeAcademicActionEvent(req,ctx,'counselor_review','success',{
    decision:'delete',actor:SECRET,
  }).decision,undefined);
  const anonymous={...req,headers:{...req.headers,cookie:''}};
  const adminOnly={...req,headers:{...req.headers,cookie:req.headers.cookie.split(';')[0]}};
  for(const denied of [anonymous,adminOnly]){
    assert.throws(()=>makeAcademicActionEvent(denied,ctx,'draft_export','success'),
      e=>e.message==='ACADEMIC_AUDIT_SESSION_REQUIRED');
  }
});

test('M-041 action logging emits exactly one sanitized line; no raw request body',()=>{
  const lines=[];
  console.info=(line)=>{lines.push(line);};
  const req=authReq('POST',{guardianAddress:SECRET,notes:SECRET});
  const event=logAcademicAction(req,{requestId:'m041-test-request'},
    'counselor_review','success',{decision:'verify',revisionNote:SECRET});
  assert.equal(lines.length,1);
  assert.deepEqual(JSON.parse(lines[0]),event);
  assert.ok(!lines[0].includes(SECRET));
  assert.ok(!lines[0].includes(req.headers.cookie));
  assert.equal(event.decision,'verify');
  console.info=priorInfo;
});

test('M-041 successful academic writes produce sanitized events; GET/conflicts do not',async()=>{
  const lines=[];
  console.info=line=>{lines.push(JSON.parse(line));};
  const paths=fakeDb();
  try {
    const pr=response();await profileHandler(authReq('PUT',profile),pr);
    assert.equal(pr.statusCode,200);
    const at=response();await attitudesHandler(authReq('PUT',grades),at);
    assert.equal(at.statusCode,200);
    const rv=response();
    await reviewHandler(authReq('POST',{action:'verify',expectedVersion:3,revisionNote:''},
      {id:REPORT}),rv);
    assert.equal(rv.statusCode,410);
    assert.deepEqual(lines.map(e=>e.action),[
      'academic_profile_save','academic_attitudes_save',
    ]);
    for(const event of lines){
      assert.equal(event.outcome,'success');
      const json=JSON.stringify(event);
      assert.ok(!json.includes(SECRET));
      assert.ok(!json.includes(STUDENT));
      assert.ok(!json.includes(REPORT));
      assert.ok(!json.includes('cookie'));
    }
    // GET must not create an action log.
    const read=response();await profileHandler(authReq('GET',undefined),read);
    assert.equal(read.statusCode,200);
    assert.equal(lines.length,2);
    assert.ok(!paths.some(path=>path.endsWith('/rpc/admin_review_counselor_report')));
    fakeDb({conflict:true});
    const conflict=response();await attitudesHandler(authReq('PUT',grades),conflict);
    assert.equal(conflict.statusCode,409);
    assert.equal(lines.length,2);
    const unauthorized=authReq('PUT',grades);
    unauthorized.headers.cookie='jg_admin_session='+createAdminSessionToken();
    const rejected=response();await attitudesHandler(unauthorized,rejected);
    assert.equal(rejected.statusCode,401);
    assert.equal(lines.length,2);
  } finally {console.info=priorInfo;}
});

test('M-041 explicitly instruments only approved academic mutations and draft downloads',()=>{
  const sources=[
    ['../server/api/admin/report-draft-archives.js','draft_snapshot_create'],
    ['../server/api/admin/report-draft-archives/[id]/export.js','draft_export'],
    ['../server/api/admin/student-profiles/[id].js','academic_profile_save'],
    ['../server/api/admin/student-attitudes.js','academic_attitudes_save'],
  ];
  for(const [path,action]of sources){
    const body=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.ok(body.includes('logAcademicAction(req,context,\''+action+'\''),path);
  }
});
