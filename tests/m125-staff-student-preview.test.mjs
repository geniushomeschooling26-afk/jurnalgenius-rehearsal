// M-125: default-OFF student create Preview cutover, source and mock HTTP.
// The real PostgREST proof is in tests/m125-staff-student-preview-postgrest.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {staffStudentPreviewCutoverRequested,executePreviewStaffStudentMutation}
  from '../server/api/_lib/staffStudentPreviewCutover.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example',SECRET='C'.repeat(48);
const ACTOR='47000000-0000-4000-8000-000000000001';
const STUDENT='20000000-0000-4000-8000-000000000125';
const TOKEN=Buffer.alloc(32,46).toString('base64url');
const env={
  VERCEL_ENV:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const value={name:'M125 Siswa',code:'M125-STUDENT',level:'SD',
  category:'SD',displayAll:false};
const record={id:STUDENT,name:value.name,code:value.code,
  level:value.level,category:value.category,displayAll:value.displayAll,
  isActive:true,createdAt:'2026-11-08T00:00:00+00:00',
  updatedAt:'2026-11-08T00:00:00+00:00'};
const reply=(more={})=>({success:true,actorId:ACTOR,
  studentId:STUDENT,code:value.code,category:value.category,
  gateRevision:0,masterEpoch:12,studentRecord:{...record},...more});
function req(body={...value}){
  const r={url:'/api/admin/students',method:'POST',query:{},
    headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      'content-type':'application/json',
      cookie:STAFF_SESSION_COOKIE+'='+TOKEN},body};
  r.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(r,{secret:SECRET});
  return r;
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(x){this.body=x;this.headersSent=true;this.writableEnded=true;
      return this;}};
}
function harness({envOverride={},replyValue=reply(),rate=true,dbStatus=200}={}){
  const calls={rate:0,db:0,payloads:[],paths:[]};
  const rest=async(path,options)=>{
    calls.db++;calls.paths.push(path);calls.payloads.push(JSON.parse(options.body));
    return {status:dbStatus,ok:dbStatus===200,
      json:async()=>replyValue};
  };
  const limiter=async()=>{calls.rate++;return rate;};
  async function run(r=req()){
    const res=response();
    await executePreviewStaffStudentMutation(r,res,{
      env:{...env,...envOverride},rest,limiter,
    });
    return res;
  }
  return {calls,run};
}
test('M-125 disabled/default or misconfigured Preview has no DB, rate or auth fallthrough',async()=>{
  assert.equal(staffStudentPreviewCutoverRequested({}),false);
  assert.equal(staffStudentPreviewCutoverRequested({
    JG_STAFF_STUDENT_CUTOVER:''}),false);
  assert.equal(staffStudentPreviewCutoverRequested({
    JG_STAFF_STUDENT_CUTOVER:'typo'}),true);
  for(const override of [
    {JG_STAFF_STUDENT_CUTOVER:undefined},{JG_STAFF_STUDENT_CUTOVER:'typo'},
    {VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {JG_STAFF_OIDC_MODE:undefined},{JG_STAFF_OIDC_MODE:'off'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://other.example'},
    {JG_STAFF_STUDENT_ORIGIN:'https://other.example'},
    {JG_STAFF_STUDENT_ORIGIN:'http://staff.jurnal.example'},
    {JG_STAFF_STUDENT_ORIGIN:'https://staff.jurnal.example/path'},
    {JG_STAFF_STUDENT_CSRF_SECRET:'short'},
    {SUPABASE_URL:'https://school.example'},
    {SUPABASE_SECRET_KEY:'sb_publishable_public'},
  ]){
    const h=harness({envOverride:override}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(override));
    assert.equal(r.body.error.code,'STAFF_STUDENT_PREVIEW_NOT_READY');
    assert.deepEqual(h.calls.paths,[]);
    assert.equal(h.calls.rate,0);
  }
});
test('M-125 real opaque cookie and CSRF make exactly one scoped create RPC and source-backed UI row',async()=>{
  const h=harness(),request=req();
  const result=await h.run(request);
  assert.equal(result.statusCode,201,JSON.stringify(result.body));
  assert.deepEqual(result.body.student,record);
  assert.equal(result.body.source,'supabase');
  assert.equal(result.body.success,true);
  assert.equal(typeof result.body.databaseDurationMs,'number');
  assert.equal(result.getHeader('Cache-Control'),'no-store, private');
  assert.equal(h.calls.db,1);
  assert.equal(h.calls.rate,1);
  assert.deepEqual(h.calls.paths,['rpc/m125_student_create_with_row']);
  const input=h.calls.payloads[0];
  assert.deepEqual(Object.keys(input).sort(),
    ['p_session_digest','p_code','p_name','p_level','p_category',
      'p_display_all','p_request_id','p_hold_ms'].sort());
  assert.equal(input.p_session_digest,staffSessionDigestFromRequest(request));
  assert.equal(input.p_code,value.code);
  assert.equal(input.p_name,value.name);
  assert.equal(input.p_category,value.category);
  assert.equal(input.p_hold_ms,0);
  assert.match(input.p_request_id,/^m125-[a-f0-9-]{36}$/);
  assert.doesNotMatch(JSON.stringify(result.body),
    /actorId|staffRole|sessionDigest|masterEpoch|gateRevision/);
});
test('M-125 denies hostile origin, forged or missing csrf, opaque cookie and body identity spoofing',async()=>{
  const bad=[
    r=>{r.headers.origin='https://evil.example';},
    r=>{r.headers.host='evil.example';},
    r=>{r.headers['sec-fetch-site']='cross-site';},
    r=>{r.headers['x-jg-student-mode']='other';},
    r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);},
    r=>{delete r.headers['x-jg-staff-csrf'];},
    r=>{r.headers.cookie='';},
    r=>{r.headers.cookie+='; '+STAFF_SESSION_COOKIE+'='+TOKEN;},
    r=>{r.headers['content-type']='text/plain';},
    r=>{r.body.actorId=ACTOR;},
    r=>{r.body.studentId=STUDENT;},
    r=>{r.body.requestId='browser-forged';},
    r=>{r.body.displayAll='false';},
    r=>{r.body.code='lowercase';},
    r=>{r.body.name='Name  with  spaces';},
    r=>{r.body.level='SMP';},
    r=>{r.query.id=STUDENT;},
    r=>{r.url='/api/admin/students?unexpected=1';},
    r=>{r.headers['content-length']='20000';},
  ];
  for(const mutate of bad){
    const h=harness(),r=req();mutate(r);
    const result=await h.run(r);
    assert.ok([401,403,413,415,422,503].includes(result.statusCode),
      JSON.stringify({status:result.statusCode,body:result.body}));
    assert.equal(h.calls.db,0,JSON.stringify(r));
  }
});
test('M-125 does not fall back for GET, UPDATE or STATUS even with a valid staff cookie',async()=>{
  for(const [method,url,query] of [
    ['GET','/api/admin/students',{}],
    ['PATCH','/api/admin/students/'+STUDENT,{id:STUDENT}],
    ['PATCH','/api/admin/students/'+STUDENT+'/status',{id:STUDENT}],
    ['POST','/api/admin/students/'+STUDENT,{id:STUDENT}],
  ]){
    const h=harness(),r=req();
    r.method=method;r.url=url;r.query=query;
    const result=await h.run(r);
    assert.equal(result.statusCode,503);
    assert.equal(result.body.error.code,'STAFF_STUDENT_OPERATION_NOT_READY');
    assert.equal(h.calls.db,0);
    assert.equal(h.calls.rate,0);
  }
});
test('M-125 handles scoped denial, exact duplicate and invalid inputs without exposing DB actors',async()=>{
  for(const [data,expectedStatus,expectedCode] of [
    [{success:false,code:'STAFF_CREATE_DENIED'},403,'STAFF_STUDENT_SCOPE_DENIED'],
    [{success:false,code:'STUDENT_DUPLICATE'},409,'STUDENT_DUPLICATE'],
    [{success:false,code:'INVALID_INPUT'},422,'STAFF_STUDENT_INPUT_DENIED'],
  ]){
    const h=harness({replyValue:data}),result=await h.run();
    assert.equal(result.statusCode,expectedStatus);
    assert.equal(result.body.error.code,expectedCode);
    assert.equal(h.calls.db,1);
    assert.notEqual(result.body.success,true);
  }
  for(const {rate,dbStatus} of [{rate:false},{dbStatus:503}]){
    const h=harness({rate,dbStatus}),result=await h.run();
    assert.equal(result.statusCode,503);
    if(rate===false)assert.equal(h.calls.db,0);
    assert.notEqual(result.body.success,true);
  }
});
test('M-125 denies forged/malformed DB row, altered actor, epoch and row fields fail closed',async()=>{
  const invalid=[
    null,[],{},reply({actorId:'fake'}),
    reply({studentId:'20000000-0000-4000-8000-000000000124'}),
    reply({code:'M125-CHANGED'}),reply({category:'SMP'}),
    reply({gateRevision:2}),reply({masterEpoch:-1}),
    reply({studentRecord:{...record,id:'20000000-0000-4000-8000-000000000124'}}),
    reply({studentRecord:{...record,code:'M125-CHANGED'}}),
    reply({studentRecord:{...record,createdAt:'garbage'}}),
    reply({studentRecord:{...record,isActive:false}}),
    reply({studentRecord:{...record,actorId:ACTOR}}),
  ];
  for(const data of invalid){
    const h=harness({replyValue:data}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify({data,body:r.body}));
    assert.equal(r.body.error.code,'STAFF_STUDENT_INVALID_REPLY');
    assert.equal(h.calls.db,1);
  }
});
test('M-125 create stays guarded and M-136 removes all legacy student writes',()=>{
  const source=read('../server/api/admin/students.js');
  assert.match(source,/staffStudentPreviewCutoverRequested/);
  assert.match(source,/executePreviewStaffStudentMutation\(req,res\)/);
  assert.ok(source.indexOf('studentWriteBarrierAllows()')<source.indexOf('requireAdminSession(req, res)'));
  for(const p of ['../server/api/admin/students.js','../server/api/admin/students/[id].js','../server/api/admin/students/[id]/status.js']){
    const route=read(p);
    assert.ok(route.includes('studentWriteBarrierAllows()'));
    assert.doesNotMatch(route,/createAdminStudent|updateAdminStudent|setAdminStudentActive/);
  }
  const live=read('../server/api/_lib/adminStudents.js');
  assert.match(live,/retiredStudentWriter/);
  assert.doesNotMatch(live,/method: 'PATCH'|method: 'POST'|m125_student_create_with_row/);
});
test('M-125 invoker SQL, Docker HTTP tests and release gates remain strictly isolated',()=>{
  const sql=read('./fixtures/m125-staff-student-row-bridge.sql');
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  const http=read('./m125-staff-student-preview-postgrest.test.mjs');
  const pkg=JSON.parse(read('../package.json'));
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.match(sql,/NEVER DEPLOY/);
  assert.match(sql,/create function public\.m125_student_create_with_row/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/v_result:=public\.m124_guarded_student_create/);
  assert.match(sql,/studentRecord/);
  assert.match(sql,/M125_DIRECT_STUDENT_DML_REOPENED/);
  assert.match(sql,/M125_PRIVILEGE_BOUNDARY_BROKEN/);
  const a=runner.indexOf('M-124 PASS:');
  const b=runner.indexOf("  # M-125:");
  const c=runner.indexOf('  # M-111 already restored');
  assert.ok(a>=0&&b>a&&c>b);
  assert.match(runner,/m125-staff-student-row-bridge\.sql/);
  assert.match(runner,/m125-staff-student-preview-postgrest\.test\.mjs/);
  assert.match(runner,/--internal \$network/);
  assert.match(runner,/M-077 cleanup: temporary containers and network removed/);
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
  assert.match(http,/M125_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.ok(pkg.scripts['qa:offline'].includes('tests/m125-staff-student-preview.test.mjs'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.ok(writer.surfaceGates.length===10&&
    writer.surfaceGates.every(g=>g.productionApproved===false));
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
});
