// M-128 default-OFF staff student GET+CAS contracts.
// Source/mock tests, separate from real disposable PostgREST Docker proofs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {staffStudentReadCandidateRequested,executePreviewStaffStudentM128Read}
  from '../server/api/_lib/staffStudentReadM128.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example',SECRET='J'.repeat(48);
const ID='20000000-0000-4000-8000-000000000071';
const ACTOR='47000000-0000-4000-8000-000000000001';
const TOKEN=Buffer.alloc(32,46).toString('base64url');
const ENV={
  JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const record={
  id:ID,code:'M128-STUDENT',name:'M128 Student',level:'SD',
  category:'Independent',displayAll:false,isActive:true,
  createdAt:'2026-11-09T00:00:00+00:00',
  updatedAt:'2026-11-09T00:00:00+00:00',
};
const reply=(more={})=>({
  success:true,actorId:ACTOR,studentId:ID,masterEpoch:12,
  gateRevision:5,studentRecord:{...record},...more,
});
function request(){
  const req={method:'GET',url:'/api/admin/students/'+ID,
    query:{id:ID},
    headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      cookie:STAFF_SESSION_COOKIE+'='+TOKEN}};
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:SECRET});
  return req;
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
function harness({overrides={},dbReply=reply(),dbStatus=200,rate=true,throwDb=false}={}){
  const calls={rate:0,paths:[],payloads:[]};
  const rest=async(path,opts)=>{
    calls.paths.push(path);
    calls.payloads.push(JSON.parse(opts.body));
    if(throwDb)throw Error('M128 synthetic database unavailable');
    return {status:dbStatus,ok:dbStatus===200,json:async()=>dbReply};
  };
  const limiter=async()=>{calls.rate++;return rate;};
  async function run(req=request()){
    const res=response();
    await executePreviewStaffStudentM128Read(req,res,{
      env:{...ENV,...overrides},rest,limiter,
    });
    return res;
  }
  return {run,calls};
}
test('M-128 separately default-OFF guard denies malformed and hosted configuration',async()=>{
  assert.equal(staffStudentReadCandidateRequested({}),false);
  assert.equal(staffStudentReadCandidateRequested({JG_STAFF_STUDENT_READ_MODE:''}),false);
  assert.equal(staffStudentReadCandidateRequested({JG_STAFF_STUDENT_READ_MODE:'typo'}),true);
  for(const overrides of [
    {JG_STAFF_STUDENT_READ_MODE:undefined},
    {JG_STAFF_STUDENT_READ_MODE:'typo'},
    {JG_STAFF_STUDENT_CUTOVER:undefined},
    {JG_STAFF_STUDENT_CUTOVER:'typo'},
    {VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {JG_STAFF_OIDC_MODE:undefined},{JG_STAFF_OIDC_MODE:'off'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://evil.example'},
    {JG_STAFF_STUDENT_ORIGIN:'http://staff.jurnal.example'},
    {JG_STAFF_STUDENT_ORIGIN:'https://staff.jurnal.example/path'},
    {JG_STAFF_STUDENT_CSRF_SECRET:'short'},
    {SUPABASE_URL:'https://prod.example'},
    {SUPABASE_SECRET_KEY:'sb_publishable_foo'},
  ]){
    const h=harness({overrides}),out=await h.run();
    assert.equal(out.statusCode,503,JSON.stringify(overrides));
    assert.equal(out.body.error.code,'STAFF_STUDENT_READ_NOT_READY');
    assert.deepEqual(h.calls.paths,[]);
    assert.equal(h.calls.rate,0);
  }
});
test('M-128 successful GET yields one source-backed student and exact CAS expectedRevision',async()=>{
  const h=harness(),req=request(),out=await h.run(req);
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.equal(out.body.source,'supabase');
  assert.deepEqual(out.body.student,record);
  assert.equal(out.body.expectedRevision,5);
  assert.equal(typeof out.body.databaseDurationMs,'number');
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  assert.equal(h.calls.rate,1);
  assert.deepEqual(h.calls.paths,['rpc/m128_scoped_student_read']);
  assert.deepEqual(h.calls.payloads,[{
    p_session_digest:staffSessionDigestFromRequest(req),
    p_student_id:ID,p_hold_ms:0,
  }]);
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|masterEpoch|gateRevision|sessionDigest/);
});
test('M-128 requires exact GET detail route without query, body or untrusted filters',async()=>{
  for(const mutate of [
    r=>{r.method='POST';},
    r=>{r.method='PATCH';},
    r=>{r.url='/api/admin/students';},
    r=>{r.url+='/status';},
    r=>{r.url+='?extra=1';},
    r=>{r.query.id=[ID];},
    r=>{r.query.id='not-uuid';},
    r=>{r.query.extra='select';},
    r=>{r.body={studentId:ID};},
    r=>{r.body='';},
    r=>{r.headers['content-type']='application/json';},
    r=>{r.headers['content-length']='10';},
  ]){
    const h=harness(),req=request();
    mutate(req);
    const out=await h.run(req);
    assert.ok([403,422].includes(out.statusCode),JSON.stringify(out.body));
    assert.equal(h.calls.paths.length,0);
    assert.equal(h.calls.rate,0);
  }
});
test('M-128 denies hostile origins, forged CSRF, opaque cookie and degraded limiter',async()=>{
  for(const mutate of [
    r=>{r.headers.host='evil.example';},
    r=>{r.headers.origin='https://evil.example';},
    r=>{r.headers['sec-fetch-site']='cross-site';},
    r=>{r.headers['x-jg-student-mode']='wrong';},
    r=>{r.headers['sec-fetch-mode']='navigate';},
    r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);},
    r=>{delete r.headers['x-jg-staff-csrf'];},
    r=>{r.headers.cookie='';},
    r=>{r.headers.cookie+='; '+STAFF_SESSION_COOKIE+'='+TOKEN;},
  ]){
    const h=harness(),req=request();mutate(req);
    const out=await h.run(req);
    assert.ok([401,403].includes(out.statusCode),JSON.stringify(out.body));
    assert.equal(h.calls.paths.length,0);
  }
  const rate=harness({rate:false}),result=await rate.run();
  assert.equal(result.statusCode,503);
  assert.equal(result.body.error.code,'STAFF_STUDENT_RATE_UNAVAILABLE');
  assert.equal(rate.calls.paths.length,0);
});
test('M-128 maps only known scoped denials and fails closed on DB failures',async()=>{
  for(const [code,status,expected] of [
    ['STAFF_SCOPE_DENIED',403,'STAFF_STUDENT_SCOPE_DENIED'],
    ['STAFF_CATEGORY_DENIED',403,'STAFF_STUDENT_SCOPE_DENIED'],
    ['STUDENT_NOT_FOUND',404,'STUDENT_NOT_FOUND'],
    ['INVALID_INPUT',422,'STAFF_STUDENT_INPUT_DENIED'],
  ]){
    const out=await harness({dbReply:{success:false,code}}).run();
    assert.equal(out.statusCode,status,code);
    assert.equal(out.body.error.code,expected);
  }
  for(const opts of [
    {dbReply:null},{dbReply:[]},{dbReply:{success:false,code:'unexpected'}},
    {dbStatus:503},{throwDb:true},
  ]){
    const out=await harness(opts).run();
    assert.equal(out.statusCode,503,JSON.stringify(out.body));
    assert.equal(out.body.success,false);
  }
});
test('M-128 rejects forged student identity, epoch, CAS or noncanonical DB row',async()=>{
  const invalid=[
    reply({actorId:'bad'}),reply({studentId:'20000000-0000-4000-8000-000000000072'}),
    reply({masterEpoch:-1}),reply({gateRevision:-1}),
    reply({gateRevision:1.5}),reply({gateRevision:'5'}),
    reply({studentRecord:{...record,id:'20000000-0000-4000-8000-000000000072'}}),
    reply({studentRecord:{...record,code:'lowercase'}}),
    reply({studentRecord:{...record,category:'SMA'}}),
    reply({studentRecord:{...record,name:'M128  Double spaces'}}),
    reply({studentRecord:{...record,isActive:'true'}}),
    reply({studentRecord:{...record,updatedAt:'invalid'}}),
    reply({studentRecord:{...record,actorId:ACTOR}}),
  ];
  for(const dbReply of invalid){
    const h=harness({dbReply}),out=await h.run();
    assert.equal(out.statusCode,503,JSON.stringify({dbReply,body:out.body}));
    assert.equal(out.body.error.code,'STAFF_STUDENT_INVALID_REPLY');
    assert.equal(h.calls.paths.length,1);
  }
});
test('M-128 SQL is restricted reader with same ordering as M-126 writer; gates remain false',()=>{
  const sql=read('./fixtures/m128-student-scoped-read-cas.sql');
  const write=read('./fixtures/m126-student-update-status-transaction.sql');
  assert.match(sql,/NEVER DEPLOY TO SCHOOL SUPABASE/);
  assert.match(sql,/create function m124_student_private\.m128_scoped_student_read/);
  assert.match(sql,/security definer/);
  assert.match(sql,/create function public\.m128_scoped_student_read/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/for share of t,s,g/);
  assert.match(sql,/from public\.m059_student_write_gates[\s\S]*?for share/);
  assert.match(sql,/from public\.students[\s\S]*?for share/);
  assert.match(sql,/from public\.m124_student_create_grants[\s\S]*?for share/);
  assert.match(sql,/gateRevision/);
  assert.match(sql,/m128_gate_read_lock_active/);
  assert.match(sql,/M128_LEAST_PRIVILEGE_BROKEN/);
  assert.doesNotMatch(sql,/grant\s+(?:insert|update|delete)\s+on\s+public\.students/i);
  assert.doesNotMatch(sql,/lock table\s+public\./i);
  assert.match(write,/from public\.m059_student_write_gates where student_id=p_student_id for update/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.length,10);
  assert.equal(writer.surfaceGates.filter(g=>g.productionApproved).length,0);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(Boolean).length,0);
});
test('M-128 preserves legacy and M-125/M-127 route safety and runs before M-122',()=>{
  const detail=read('../server/api/admin/students/[id].js');
  const list=read('../server/api/admin/students.js');
  const status=read('../server/api/admin/students/[id]/status.js');
  const live=read('../server/api/_lib/adminStudents.js');
  assert.match(detail,/executePreviewStaffStudentM128Read\(req,res\)/);
  assert.match(detail,/staffStudentReadCandidateRequested\(\)/);
  assert.match(detail,/req\.method === 'GET'/);
  assert.match(detail,/req\.method !== 'PATCH'/);
  for(const s of [detail,list]){
    assert.match(s,/staffStudentPreviewCutoverRequested\(\)/);
    assert.match(s,/staffStudentMutationCandidateRequested\(\)/);
    assert.match(s,/staffStudentReadCandidateRequested\(\)/);
  }
  assert.ok(status.includes('studentWriteBarrierAllows()'));
  assert.doesNotMatch(live,/m128_scoped_student_read/);
  assert.doesNotMatch(live,/m126_guarded_student_mutate/);
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.ok(runner.indexOf('M-127 PASS:')<runner.indexOf('  # M-128:'));
  assert.ok(runner.indexOf('  # M-128:')<runner.indexOf('  # M-111 already restored'));
  assert.match(runner,/m128-student-scoped-read-cas\.sql/);
  assert.match(runner,/m128-staff-student-read-postgrest\.test\.mjs/);
  const http=read('./m128-staff-student-read-postgrest.test.mjs');
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
  assert.match(http,/M128_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M128_GATE_SHARE_LOCK_NOT_OBSERVED/);
  const pkg=JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['qa:offline'],/m128-staff-student-read\.test\.mjs/);
});
