// M-127: offline fail-closed integration contract for a separate, default-OFF
// student PATCH candidate. Real DB proof is in the disposable M-077 runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {staffStudentMutationCandidateRequested,
  executePreviewStaffStudentM127Mutation}
  from '../server/api/_lib/staffStudentMutationM127.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest}
  from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example',SECRET='Z'.repeat(48);
const ID='20000000-0000-4000-8000-000000000071';
const ACTOR='47000000-0000-4000-8000-000000000001';
const TOKEN=Buffer.alloc(32,46).toString('base64url');
const ENV={
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const update={code:'M127-UPDATED',name:'M127 Updated',level:'SD',
  category:'Independent',displayAll:true,expectedRevision:4};
const status={isActive:false,expectedRevision:5};
const createdAt='2026-11-09T01:02:03+00:00';
const rowFor=(action='update')=>({
  id:ID,code:action==='update'?update.code:'M126-RACE-WIN',
  name:action==='update'?update.name:'Existing Student',
  level:'SD',category:action==='update'?'Independent':'SD',
  displayAll:action==='update',isActive:action==='update',
  createdAt,updatedAt:createdAt,
});
const reply=(action='update',override={})=>({
  success:true,studentId:ID,actorId:ACTOR,action,
  masterEpoch:12,gateRevision:(action==='update'?update:status).expectedRevision+1,
  studentRecord:rowFor(action),...override,
});
function request(action='update',body){
  const url='/api/admin/students/'+ID+(action==='status'?'/status':'');
  const req={url,method:'PATCH',query:{id:ID},
    headers:{host:'staff.jurnal.example',origin:ORIGIN,
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      'content-type':'application/json',
      cookie:STAFF_SESSION_COOKIE+'='+TOKEN},
    body:body||{...(action==='update'?update:status)}};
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
  const calls={paths:[],payloads:[],rate:0};
  const rest=async(path,opts)=>{
    calls.paths.push(path);calls.payloads.push(JSON.parse(opts.body));
    if(throwDb)throw Error('DB unavailable');
    return {status:dbStatus,ok:dbStatus===200,json:async()=>dbReply};
  };
  const limiter=async()=>{calls.rate++;return rate;};
  async function run(req=request()){
    const res=response();
    await executePreviewStaffStudentM127Mutation(req,res,{
      env:{...ENV,...overrides},rest,limiter,
    });
    return res;
  }
  return {run,calls};
}
test('M-127 requires independent opt-in and exact Preview-only environment',async()=>{
  assert.equal(staffStudentMutationCandidateRequested({}),false);
  assert.equal(staffStudentMutationCandidateRequested({JG_STAFF_STUDENT_MUTATION_MODE:''}),false);
  assert.equal(staffStudentMutationCandidateRequested({JG_STAFF_STUDENT_MUTATION_MODE:'typo'}),true);
  for(const overrides of [
    {JG_STAFF_STUDENT_MUTATION_MODE:undefined},
    {JG_STAFF_STUDENT_MUTATION_MODE:'typo'},
    {JG_STAFF_STUDENT_CUTOVER:undefined},
    {JG_STAFF_STUDENT_CUTOVER:'garbage'},
    {VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {JG_STAFF_OIDC_MODE:'off'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://wrong.example'},
    {JG_STAFF_STUDENT_ORIGIN:'http://staff.jurnal.example'},
    {JG_STAFF_STUDENT_ORIGIN:'https://staff.jurnal.example/extra'},
    {JG_STAFF_STUDENT_CSRF_SECRET:'short'},
    {SUPABASE_URL:'https://production.example'},
    {SUPABASE_SECRET_KEY:'sb_publishable_only'},
  ]){
    const h=harness({overrides}),out=await h.run();
    assert.equal(out.statusCode,503,JSON.stringify(overrides));
    assert.equal(out.body.error.code,'STAFF_STUDENT_MUTATION_NOT_READY');
    assert.equal(h.calls.paths.length,0);
    assert.equal(h.calls.rate,0);
  }
});
test('M-127 UPDATE binds exact staff cookie, CAS and scoped SQL RPC, returns row only',async()=>{
  const h=harness(),req=request(),out=await h.run(req);
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.equal(out.body.success,true);
  assert.deepEqual(out.body.student,rowFor());
  assert.equal(out.getHeader('Cache-Control'),'no-store, private');
  assert.equal(h.calls.rate,1);
  assert.deepEqual(h.calls.paths,['rpc/m126_guarded_student_mutate']);
  const x=h.calls.payloads[0];
  assert.deepEqual(Object.keys(x).sort(),[
    'p_session_digest','p_student_id','p_action','p_code','p_name',
    'p_level','p_category','p_display_all','p_is_active',
    'p_expected_revision','p_request_id','p_hold_ms',
  ].sort());
  assert.equal(x.p_session_digest,staffSessionDigestFromRequest(req));
  assert.equal(x.p_student_id,ID);
  assert.equal(x.p_action,'update');
  assert.equal(x.p_code,update.code);
  assert.equal(x.p_category,update.category);
  assert.equal(x.p_display_all,update.displayAll);
  assert.equal(x.p_expected_revision,4);
  assert.equal(x.p_is_active,null);
  assert.equal(x.p_hold_ms,0);
  assert.match(x.p_request_id,/^m127-[a-f0-9-]{36}$/);
  assert.doesNotMatch(JSON.stringify(out.body),/actorId|masterEpoch|gateRevision|sessionDigest/);
});
test('M-127 STATUS binds only status and expected revision, never fabricated actor',async()=>{
  const h=harness({dbReply:reply('status')});
  const out=await h.run(request('status'));
  assert.equal(out.statusCode,200,JSON.stringify(out.body));
  assert.deepEqual(out.body.student,rowFor('status'));
  const x=h.calls.payloads[0];
  assert.equal(x.p_action,'status');assert.equal(x.p_expected_revision,5);
  assert.equal(x.p_is_active,false);
  for(const field of ['p_code','p_name','p_level','p_category','p_display_all'])
    assert.equal(x[field],null);
  assert.equal(h.calls.paths.length,1);
});
test('M-127 rejects invalid route, extra query, forged actor and malformed CAS before DB',async()=>{
  const actions=[
    r=>{r.url='/api/admin/students';},
    r=>{r.url+='/extra';},
    r=>{r.url+='?id=1';},
    r=>{r.query.id=[ID];},
    r=>{r.query.other='extra';},
    r=>{r.query.id='not-a-uuid';},
    r=>{r.method='GET';},
    r=>{r.body.actorId=ACTOR;},
    r=>{r.body.requestId='attacker-selected';},
    r=>{r.body.studentId=ID;},
    r=>{r.body.expectedRevision=-1;},
    r=>{r.body.expectedRevision=1.1;},
    r=>{r.body.expectedRevision=Number.MAX_SAFE_INTEGER;},
    r=>{delete r.body.expectedRevision;},
    r=>{r.body.code='lowercase';},
    r=>{r.body.name='Bad  spaces';},
    r=>{r.body.category='SD';r.body.level='SMA';},
    r=>{r.body.isActive=false;},
  ];
  for(const mutate of actions){
    const h=harness(),req=request();mutate(req);
    const out=await h.run(req);
    assert.ok([403,422].includes(out.statusCode),JSON.stringify({req,out}));
    assert.equal(h.calls.paths.length,0);
  }
  for(const mutate of [
    r=>{r.body.isActive='false';},
    r=>{r.body.expectedRevision=null;},
    r=>{r.body.name='Forged';},
  ]){
    const h=harness(),req=request('status');mutate(req);
    const out=await h.run(req);
    assert.equal(out.statusCode,422,JSON.stringify(out.body));
    assert.equal(h.calls.paths.length,0);
  }
});
test('M-127 denies origin, CSRF, cookie, content-type and degraded limiter',async()=>{
  for(const mutate of [
    r=>{r.headers.origin='https://evil.example';},
    r=>{r.headers.host='evil.example';},
    r=>{r.headers['sec-fetch-site']='cross-site';},
    r=>{r.headers['x-jg-student-mode']='typo';},
    r=>{r.headers['x-jg-staff-csrf']='X'.repeat(43);},
    r=>{delete r.headers['x-jg-staff-csrf'];},
    r=>{r.headers.cookie='';},
    r=>{r.headers.cookie+='; '+STAFF_SESSION_COOKIE+'='+TOKEN;},
    r=>{r.headers['content-type']='text/plain';},
    r=>{r.headers['content-length']='20000';},
  ]){
    const h=harness(),req=request();mutate(req);
    const out=await h.run(req);
    assert.ok([401,403,413,415].includes(out.statusCode),JSON.stringify(out.body));
    assert.equal(h.calls.paths.length,0);
  }
  const h=harness({rate:false}),out=await h.run();
  assert.equal(out.statusCode,503);
  assert.equal(out.body.error.code,'STAFF_STUDENT_RATE_UNAVAILABLE');
  assert.equal(h.calls.paths.length,0);
});
test('M-127 exposes only bounded conflict codes, all unexpected DB failures fail closed',async()=>{
  for(const [code,statusExpected,error] of [
    ['STAFF_SCOPE_DENIED',403,'STAFF_STUDENT_SCOPE_DENIED'],
    ['STAFF_CATEGORY_DENIED',403,'STAFF_STUDENT_SCOPE_DENIED'],
    ['STUDENT_DUPLICATE',409,'STUDENT_DUPLICATE'],
    ['STALE_REVISION',409,'STUDENT_REVISION_CONFLICT'],
    ['NO_CHANGE',409,'STUDENT_REVISION_CONFLICT'],
    ['INVALID_INPUT',422,'STAFF_STUDENT_INPUT_DENIED'],
    ['STUDENT_NOT_FOUND',404,'STUDENT_NOT_FOUND'],
  ]){
    const h=harness({dbReply:{success:false,code}}),out=await h.run();
    assert.equal(out.statusCode,statusExpected,code);
    assert.equal(out.body.error.code,error);
  }
  for(const opts of [
    {dbReply:{success:false,code:'STUDENT_GATE_MISSING'}},
    {dbReply:{success:false,code:'unknown-leak'}},
    {dbReply:{code:'23514'},dbStatus:400},
    {throwDb:true},
  ]){
    const out=await harness(opts).run();
    assert.equal(out.statusCode,503,JSON.stringify(opts));
    assert.equal(out.body.success,false);
  }
  const collision=await harness({dbReply:{code:'23505'},dbStatus:409}).run();
  assert.equal(collision.statusCode,409);
  assert.equal(collision.body.error.code,'STUDENT_REVISION_CONFLICT');
});
test('M-127 rejects mismatched or forged source-backed response',async()=>{
  const invalid=[
    null,[],{},reply('status'),reply('update',{studentId:'20000000-0000-4000-8000-000000000072'}),
    reply('update',{actorId:'fake'}),reply('update',{masterEpoch:-1}),
    reply('update',{gateRevision:4}),reply('update',{gateRevision:9}),
    reply('update',{studentRecord:{...rowFor(),id:'20000000-0000-4000-8000-000000000072'}}),
    reply('update',{studentRecord:{...rowFor(),name:'Fake'}}),
    reply('update',{studentRecord:{...rowFor(),createdAt:'invalid'}}),
    reply('update',{studentRecord:{...rowFor(),isActive:'true'}}),
    reply('update',{studentRecord:{...rowFor(),actorId:ACTOR}}),
  ];
  for(const dbReply of invalid){
    const h=harness({dbReply}),out=await h.run();
    assert.equal(out.statusCode,503,JSON.stringify({dbReply,out:out.body}));
    assert.equal(out.body.error.code,'STAFF_STUDENT_INVALID_REPLY');
    assert.equal(h.calls.paths.length,1);
  }
});
test('M-127 source wiring remains default-off, isolated and release gates closed',()=>{
  const create=read('../server/api/admin/students.js');
  const updateSource=read('../server/api/admin/students/[id].js');
  const statusSource=read('../server/api/admin/students/[id]/status.js');
  const preview=read('../server/api/_lib/staffStudentPreviewCutover.js');
  const live=read('../server/api/_lib/adminStudents.js');
  for(const source of [create,updateSource,statusSource]){
    assert.ok(source.includes('studentWriteBarrierAllows()'));
    assert.doesNotMatch(source,/createAdminStudent|updateAdminStudent|setAdminStudentActive/);
  }
  for(const source of [updateSource,statusSource]){
    assert.match(source,/executePreviewStaffStudentM127Mutation\(req,res\)/);
    assert.doesNotMatch(source,/requireAdminSession/);
  }
  assert.doesNotMatch(preview,/rpc\/m126_guarded_student_mutate/);
  assert.doesNotMatch(live,/m126_guarded_student_mutate/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(g=>g.productionApproved).length,0);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(Boolean).length,0);
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.ok(runner.indexOf('M-126 PASS:')<runner.indexOf('  # M-127:'));
  assert.ok(runner.indexOf('  # M-127:')<runner.indexOf('  # M-111 already restored'));
  assert.match(runner,/m127-staff-student-mutation-postgrest\.test\.mjs/);
  const pkg=JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['qa:offline'],/m127-staff-student-mutation\.test\.mjs/);
});
