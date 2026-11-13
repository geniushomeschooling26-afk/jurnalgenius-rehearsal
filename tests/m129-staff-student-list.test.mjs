// M-129: offline contracts for default-off, scoped keyset student list.
// Actual database / concurrent lock checks run only in disposable M-077.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {staffStudentListCandidateRequested,executePreviewStaffStudentM129List}
  from '../server/api/_lib/staffStudentListM129.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example',SECRET='Y'.repeat(48);
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ACTOR='47000000-0000-4000-8000-000000000001';
const TOKEN=Buffer.alloc(32,46).toString('base64url');
const ENV={
  JG_STAFF_STUDENT_LIST_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const rowA={id:A,code:'M128-A-CAS',name:'M128 Postwrite Student',level:'SD',
  category:'Independent',isActive:true,expectedRevision:5};
const rowB={id:B,code:'M010-S2',name:'Second Student',level:'SD',
  category:'SD',isActive:false,expectedRevision:6};
const reply=(records=[rowA,rowB],more={})=>({
  success:true,actorId:ACTOR,masterEpoch:12,records,
  hasMore:false,nextCursor:null,...more,
});
function request(limit='2',cursor=null){
  const url='/api/admin/students?limit='+limit+
    (cursor===null?'':'&cursor='+cursor);
  const query={limit,...(cursor!==null?{cursor}:{})};
  const req={method:'GET',url,query,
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
function harness({envOverride={},dbReply=reply(),dbStatus=200,
  rate=true,throwDb=false}={}){
  const calls={paths:[],payloads:[],rate:0};
  const rest=async(path,opts)=>{
    calls.paths.push(path);calls.payloads.push(JSON.parse(opts.body));
    if(throwDb)throw Error('Synthetic DB unavailable');
    return {status:dbStatus,ok:dbStatus===200,json:async()=>dbReply};
  };
  const limiter=async()=>{calls.rate++;return rate;};
  async function run(req=request()){
    const out=response();
    await executePreviewStaffStudentM129List(req,out,{
      env:{...ENV,...envOverride},rest,limiter,
    });
    return out;
  }
  return {run,calls};
}
test('M-129 is a separate default-OFF Preview-only candidate and misconfiguration fails closed',async()=>{
  assert.equal(staffStudentListCandidateRequested({}),false);
  assert.equal(staffStudentListCandidateRequested({JG_STAFF_STUDENT_LIST_MODE:''}),false);
  assert.equal(staffStudentListCandidateRequested({JG_STAFF_STUDENT_LIST_MODE:'wrong'}),true);
  for(const envOverride of [
    {JG_STAFF_STUDENT_LIST_MODE:undefined},
    {JG_STAFF_STUDENT_LIST_MODE:'wrong'},
    {JG_STAFF_STUDENT_CUTOVER:undefined},
    {JG_STAFF_STUDENT_CUTOVER:'typo'},
    {VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {JG_STAFF_OIDC_MODE:'off'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://other.example'},
    {JG_STAFF_STUDENT_ORIGIN:'http://staff.jurnal.example'},
    {JG_STAFF_STUDENT_ORIGIN:'https://staff.jurnal.example/path'},
    {JG_STAFF_STUDENT_CSRF_SECRET:'weak'},
    {SUPABASE_URL:'https://school.example'},
    {SUPABASE_SECRET_KEY:'sb_publishable_only'},
  ]){
    const h=harness({envOverride}),out=await h.run();
    assert.equal(out.statusCode,503,JSON.stringify(envOverride));
    assert.equal(out.body.error.code,'STAFF_STUDENT_LIST_NOT_READY');
    assert.deepEqual(h.calls.paths,[]);
    assert.equal(h.calls.rate,0);
  }
});
test('M-129 list uses one scoped RPC with cookie-derived staff digest and bounded rows',async()=>{
  const h=harness(),req=request(),out=await h.run(req);
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.deepEqual(out.body.students,[rowA,rowB]);
  assert.equal(out.body.hasMore,false);
  assert.equal(out.body.nextCursor,null);
  assert.equal(out.body.source,'supabase');
  assert.equal(typeof out.body.databaseDurationMs,'number');
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  assert.equal(h.calls.rate,1);
  assert.deepEqual(h.calls.paths,['rpc/m129_scoped_student_list']);
  assert.deepEqual(h.calls.payloads,[{
    p_session_digest:staffSessionDigestFromRequest(req),
    p_cursor:null,p_page_size:2,p_hold_ms:0,
  }]);
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|masterEpoch|sessionDigest|gateRevision|totalCount/);
});
test('M-129 keyset pages expose exact next cursor and permit empty terminal page',async()=>{
  const first=harness({dbReply:reply([rowA],{hasMore:true,nextCursor:A})});
  const one=await first.run(request('1'));
  assert.equal(one.statusCode,200,JSON.stringify(one.body));
  assert.deepEqual(one.body.students,[rowA]);
  assert.equal(one.body.hasMore,true);
  assert.equal(one.body.nextCursor,A);
  const second=harness({dbReply:reply([rowB])});
  const two=await second.run(request('1',A));
  assert.equal(two.statusCode,200,JSON.stringify(two.body));
  assert.deepEqual(two.body.students,[rowB]);
  assert.equal(second.calls.payloads[0].p_cursor,A);
  assert.equal(two.body.hasMore,false);
  assert.equal(two.body.nextCursor,null);
  const empty=harness({dbReply:reply([])});
  const last=await empty.run(request('50',B));
  assert.equal(last.statusCode,200);
  assert.deepEqual(last.body.students,[]);
  assert.equal(last.body.nextCursor,null);
  assert.equal(last.body.hasMore,false);
});
test('M-129 rejects invalid cursor, noncanonical query, filters, bodies and methods before RPC',async()=>{
  const invalid=[
    r=>{r.method='POST';},
    r=>{r.method='PATCH';},
    r=>{r.url='/api/admin/students';},
    r=>{r.url='/api/admin/students?cursor='+A+'&limit=2';},
    r=>{r.url+='&select=*';},
    r=>{r.query.other='metadata';},
    r=>{r.query.limit='0';r.url='/api/admin/students?limit=0';},
    r=>{r.query.limit='51';r.url='/api/admin/students?limit=51';},
    r=>{r.query.limit='01';r.url='/api/admin/students?limit=01';},
    r=>{r.query.limit='1000';r.url='/api/admin/students?limit=1000';},
    r=>{r.query.limit=2;},
    r=>{r.query.limit=['2'];},
    r=>{r.query.cursor=[A];},
    r=>{r.query.cursor='NOT-UUID';},
    r=>{r.query.cursor=A.toUpperCase();},
    r=>{r.body={actorId:ACTOR};},
    r=>{r.headers['content-type']='application/json';},
    r=>{r.headers['content-length']='100';},
  ];
  for(const mutator of invalid){
    const h=harness(),req=request();mutator(req);
    const out=await h.run(req);
    assert.ok([422].includes(out.statusCode),JSON.stringify({req,body:out.body}));
    assert.equal(h.calls.paths.length,0);
    assert.equal(h.calls.rate,0);
  }
});
test('M-129 rejects hostile origin, forged CSRF, missing cookie and degraded limiter',async()=>{
  for(const change of [
    r=>{r.headers.origin='https://evil.example';},
    r=>{r.headers.host='evil.example';},
    r=>{r.headers['sec-fetch-site']='cross-site';},
    r=>{r.headers['sec-fetch-mode']='navigate';},
    r=>{r.headers['x-jg-student-mode']='legacy';},
    r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);},
    r=>{delete r.headers['x-jg-staff-csrf'];},
    r=>{r.headers.cookie='';},
    r=>{r.headers.cookie+='; '+STAFF_SESSION_COOKIE+'='+TOKEN;},
  ]){
    const h=harness(),req=request();change(req);
    const out=await h.run(req);
    assert.ok([401,403].includes(out.statusCode),JSON.stringify(out.body));
    assert.equal(h.calls.paths.length,0);
  }
  const rate=harness({rate:false}),r=await rate.run();
  assert.equal(r.statusCode,503);
  assert.equal(r.body.error.code,'STAFF_STUDENT_RATE_UNAVAILABLE');
  assert.equal(rate.calls.paths.length,0);
});
test('M-129 maps scoped denials and rejects unexpected database replies without leaks',async()=>{
  for(const [code,status,expected] of [
    ['STAFF_SCOPE_DENIED',403,'STAFF_STUDENT_SCOPE_DENIED'],
    ['STAFF_SCOPE_CHANGED',403,'STAFF_STUDENT_SCOPE_DENIED'],
    ['INVALID_INPUT',422,'STAFF_STUDENT_PAGE_INVALID'],
  ]){
    const out=await harness({dbReply:{success:false,code}}).run();
    assert.equal(out.statusCode,status,code);
    assert.equal(out.body.error.code,expected);
  }
  for(const options of [
    {dbReply:null},{dbReply:[]},{dbReply:{}},
    {dbReply:{success:false,code:'STUDENT_GATE_MISSING'}},
    {dbReply:{success:false,code:'unexpected-internal'}},
    {dbStatus:503},{throwDb:true},
  ]){
    const out=await harness(options).run();
    assert.equal(out.statusCode,503,JSON.stringify(out.body));
    assert.equal(out.body.success,false);
    assert.doesNotMatch(JSON.stringify(out.body),/requestId|actorId|sessionDigest/);
  }
});
test('M-129 refuses oversized, unsorted, forged or inconsistent cursor / CAS records',async()=>{
  const bad=[
    reply([rowB,rowA]),reply([rowA,rowA]),reply([rowA,rowB,rowB]),
    reply([rowA],{hasMore:true,nextCursor:B}),
    reply([],{hasMore:true,nextCursor:A}),
    reply([rowA],{hasMore:true,nextCursor:A}),
    reply([rowA],{nextCursor:A}),
    reply([rowA],{hasMore:'true'}),
    reply([rowA],{actorId:'bad'}),
    reply([rowA],{masterEpoch:-1}),
    reply([rowA],{studentId:A}),
    reply([{...rowA,id:B},rowB]),
    reply([{...rowA,code:'bad lower'}]),
    reply([{...rowA,name:'Double  Space'}]),
    reply([{...rowA,category:'SMA'}]),
    reply([{...rowA,isActive:'true'}]),
    reply([{...rowA,expectedRevision:-1}]),
    reply([{...rowA,expectedRevision:'5'}]),
    reply([{...rowA,staffId:ACTOR}]),
  ];
  for(const dbReply of bad){
    const h=harness({dbReply}),out=await h.run(request('2'));
    assert.equal(out.statusCode,503,JSON.stringify({dbReply,out:out.body}));
    assert.equal(out.body.error.code,'STAFF_STUDENT_INVALID_REPLY');
    assert.equal(h.calls.paths.length,1);
  }
  const before=harness({dbReply:reply([rowA])});
  const out=await before.run(request('2',A));
  assert.equal(out.statusCode,503,'cursor cannot repeat previous row');
});
test('M-129 source / SQL / Docker remain least-privileged and release gates still closed',()=>{
  const sql=read('./fixtures/m129-student-scoped-keyset-list.sql');
  assert.match(sql,/NEVER DEPLOY TO SCHOOL SUPABASE/);
  assert.match(sql,/create function m124_student_private\.m129_scoped_student_list/);
  assert.match(sql,/security definer/);
  assert.match(sql,/create function public\.m129_scoped_student_list/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/p_page_size not between 1 and 50/);
  assert.match(sql,/limit \(p_page_size\+1\)/);
  assert.match(sql,/for share of t,s/);
  assert.match(sql,/from public\.m059_student_write_gates[\s\S]*?for share/);
  assert.match(sql,/from public\.students[\s\S]*?for share/);
  assert.match(sql,/from public\.m124_student_create_grants[\s\S]*?for share/);
  assert.match(sql,/STAFF_SCOPE_CHANGED/);
  assert.match(sql,/nextCursor/);
  assert.doesNotMatch(sql,/lock table\s+public\./i);
  assert.doesNotMatch(sql,/grant\s+(?:insert|update|delete)\s+on\s+public\.students/i);
  const list=read('../server/api/admin/students.js');
  const detail=read('../server/api/admin/students/[id].js');
  const status=read('../server/api/admin/students/[id]/status.js');
  for(const route of [list,detail]){
    assert.match(route,/staffStudentListCandidateRequested\(\)/);
    assert.ok(route.includes('studentWriteBarrierAllows()'));
  }
  assert.ok(list.indexOf('staffStudentPreviewCutoverRequested()')<list.indexOf('requireAdminSession(req, res)'));
  assert.doesNotMatch(status,/requireAdminSession/);
  assert.match(list,/executePreviewStaffStudentM129List\(req,res\)/);
  const adapter=read('../server/api/_lib/staffStudentListM129.js');
  assert.ok(adapter.includes("rest('rpc/m129_scoped_student_list'"));
  for(const name of ['students?','teachers?','subjects?','journals?',
    'student_academic_profiles?','student_monthly_attitudes?']){
    assert.equal(adapter.includes("rest('"+name),false,
      'M129 adapter must never call raw source DML endpoint '+name);
  }
  const m061=JSON.parse(read('./fixtures/m061-source-writer-manifest.json'));
  assert.ok(m061.excluded.some(x=>x.path==='server/api/_lib/staffStudentListM129.js'
    &&x.reason.includes('read-only')));
  const live=read('../server/api/_lib/adminStudents.js');
  assert.doesNotMatch(live,/m129_scoped_student_list/);
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.ok(runner.indexOf('M-128 PASS:')<runner.indexOf('  # M-129:'));
  assert.ok(runner.indexOf('  # M-129:')<runner.indexOf('  # M-111 already restored'));
  assert.match(runner,/m129-staff-student-list-postgrest\.test\.mjs/);
  assert.match(runner,/m129-student-scoped-keyset-list\.sql/);
  const http=read('./m129-staff-student-list-postgrest.test.mjs');
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
  assert.match(http,/M129_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  const pkg=JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['qa:offline'],/m129-staff-student-list\.test\.mjs/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(g=>g.productionApproved).length,0);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(Boolean).length,0);
});
