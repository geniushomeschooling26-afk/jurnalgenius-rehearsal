// M-130 default-OFF Staff Student UI and atomic CSRF bootstrap contracts.
// Source and fake-HTTP only. Real PostgREST proof is inside disposable M-077.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  staffStudentUiBootstrapRequested,executePreviewStaffStudentM130Bootstrap,
} from '../server/api/_lib/staffStudentBootstrapM130.js';
import {
  staffStudentUiRequested,listPreviewStaffStudents,readPreviewStaffStudent,
  updatePreviewStaffStudent,changePreviewStaffStudentStatus,
} from '../src/features/admin/students/staffStudentPreviewApi.js';
import {
  STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,staffSessionDigestFromRequest,
} from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example',SECRET='Q'.repeat(48);
const TOKEN=Buffer.alloc(32,46).toString('base64url');
const ACTOR='47000000-0000-4000-8000-000000000001';
const ID='20000000-0000-4000-8000-000000000071';
const ENV={
  JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',
  JG_STAFF_STUDENT_LIST_MODE:'preview',
  JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',VERCEL_ENV:'preview',
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
};
const proof={actorId:ACTOR,role:'academic_admin'};
const LIST={id:ID,code:'M130-TEST',name:'M130 Student',level:'SD',
  category:'Independent',isActive:true,expectedRevision:5};
const RECORD={id:ID,code:LIST.code,name:LIST.name,level:'SD',
  category:'Independent',displayAll:true,isActive:true,
  createdAt:'2026-11-10T00:00:00+00:00',
  updatedAt:'2026-11-10T00:00:00+00:00'};
function request(){
  return {url:'/api/admin/staff-student-bootstrap',method:'GET',query:{},
    headers:{host:'staff.jurnal.example',
      'sec-fetch-site':'same-origin','x-jg-student-mode':'preview',
      cookie:STAFF_SESSION_COOKIE+'='+TOKEN}};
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
function harness({config={},dbReply=proof,dbStatus=200,rate=true,throwDb=false}={}){
  const calls={paths:[],payloads:[],rate:0,rateParams:null};
  const rest=async(path,opts)=>{
    calls.paths.push(path);calls.payloads.push(JSON.parse(opts.body));
    if(throwDb)throw Error('M130 synthetic unavailable');
    return {status:dbStatus,ok:dbStatus===200,json:async()=>dbReply};
  };
  const limiter=async(r,s,params)=>{
    calls.rate++;calls.rateParams=params;
    return rate;
  };
  async function run(req=request()){
    const res=response();
    await executePreviewStaffStudentM130Bootstrap(req,res,{
      env:{...ENV,...config},rest,limiter,
    });
    return res;
  }
  return {run,calls};
}
function clientFetch({badBoot=false,badList=false,conflict=false}={}){
  const calls=[];
  const csrf=makeStaffSessionCsrfToken(request(),{secret:SECRET});
  async function fetchImpl(path,options){
    calls.push({path,options});
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['X-JG-Student-Mode'],'preview');
    assert.equal(options.headers.Origin,undefined);
    if(path==='/api/admin/staff-student-bootstrap'){
      assert.equal(options.method,'GET');
      assert.equal(options.headers['X-JG-Staff-CSRF'],undefined);
      return {ok:!badBoot,status:badBoot?401:200,
        json:async()=>badBoot?
          {success:false,error:{code:'STAFF_STUDENT_SESSION_DENIED'}}:
          {success:true,role:'academic_admin',csrfToken:csrf}};
    }
    assert.equal(options.headers['X-JG-Staff-CSRF'],csrf);
    if(path==='/api/admin/students?limit=1')
      return {ok:!badList,status:badList?403:200,json:async()=>badList?
        {success:false,error:{code:'STAFF_STUDENT_SCOPE_DENIED'}}:
        {success:true,source:'supabase',students:[LIST],
          hasMore:false,nextCursor:null,databaseDurationMs:2}};
    if(path==='/api/admin/students/'+ID&&options.method==='GET')
      return {ok:true,status:200,json:async()=>({
        success:true,student:{...RECORD},expectedRevision:5,
      })};
    if(path==='/api/admin/students/'+ID&&options.method==='PATCH'){
      const body=JSON.parse(options.body);
      assert.deepEqual(body,{name:LIST.name,code:LIST.code,level:'SD',
        category:'Independent',displayAll:true,expectedRevision:5});
      return {ok:!conflict,status:conflict?409:200,
        json:async()=>conflict?{success:false,error:{code:'STUDENT_REVISION_CONFLICT'}}:
          {success:true,student:{...RECORD}}};
    }
    if(path==='/api/admin/students/'+ID+'/status'&&options.method==='PATCH'){
      const body=JSON.parse(options.body);
      assert.deepEqual(body,{isActive:false,expectedRevision:5});
      return {ok:true,status:200,json:async()=>({
        success:true,student:{...RECORD,isActive:false},
      })};
    }
    throw Error('Unexpected M130 fake browser request: '+path);
  }
  return {calls,fetchImpl};
}

test('M-130 bootstrap is independently default-off and requires all three M-127/128/129 gates',async()=>{
  assert.equal(staffStudentUiBootstrapRequested({}),false);
  assert.equal(staffStudentUiBootstrapRequested({
    JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'typo'}),true);
  for(const config of [
    {JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:undefined},
    {JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'typo'},
    {JG_STAFF_STUDENT_CUTOVER:undefined},
    {JG_STAFF_STUDENT_LIST_MODE:undefined},
    {JG_STAFF_STUDENT_READ_MODE:undefined},
    {JG_STAFF_STUDENT_MUTATION_MODE:undefined},
    {VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {JG_STAFF_OIDC_MODE:'off'},
    {SUPABASE_URL:'https://school.example'},
    {SUPABASE_SECRET_KEY:'sb_publishable_wrong'},
    {JG_STAFF_STUDENT_CSRF_SECRET:'short'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://evil.example'},
    {JG_STAFF_STUDENT_ORIGIN:'http://staff.jurnal.example'},
  ]){
    const h=harness({config}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(config));
    assert.equal(r.body.error.code,'STAFF_STUDENT_UI_DISABLED');
    assert.deepEqual(h.calls.paths,[]);
    assert.equal(h.calls.rate,0);
  }
});
test('M-130 browser GET without Origin uses exact atomic M-134 identity proof and only returns derived CSRF',async()=>{
  const h=harness(),req=request(),r=await h.run(req);
  assert.equal(r.statusCode,200,JSON.stringify(r.body));
  assert.deepEqual(r.body,{success:true,role:'academic_admin',
    csrfToken:makeStaffSessionCsrfToken(req,{secret:SECRET})});
  assert.deepEqual(h.calls.paths,['rpc/m134_student_bootstrap_for_staff']);
  assert.deepEqual(h.calls.payloads,[{
    p_session_digest:staffSessionDigestFromRequest(req),
  }]);
  assert.equal(h.calls.rate,1);
  assert.equal(h.calls.rateParams.failClosed,true);
  assert.equal(r.getHeader('Cache-Control'),'no-store, private');
  assert.doesNotMatch(JSON.stringify(r.body),/actorId|masterEpoch|sessionDigest|staffId/);
  assert.equal(r.getHeader('Referrer-Policy'),'no-referrer');
});
test('M-130 rejects hostile route/host/mode/query/body and origin before RPC',async()=>{
  for(const mutate of [
    r=>{r.url+='/';},r=>{r.url+='?x=1';},
    r=>{r.method='POST';},r=>{r.query.role='academic_admin';},
    r=>{r.body={studentId:ID};},
    r=>{r.headers['content-type']='application/json';},
    r=>{r.headers['content-length']='10';},
    r=>{r.headers.host='evil.example';},
    r=>{r.headers.origin='https://evil.example';},
    r=>{r.headers['sec-fetch-site']='cross-site';},
    r=>{r.headers['sec-fetch-mode']='navigate';},
    r=>{r.headers['x-jg-student-mode']='wrong';},
  ]){
    const h=harness(),req=request();mutate(req);const out=await h.run(req);
    assert.equal(out.statusCode,403,JSON.stringify(out.body));
    assert.deepEqual(h.calls.paths,[]);
    assert.equal(h.calls.rate,0);
  }
});
test('M-130 denies unknown session, degraded limiter and malformed/failed atomic DB proof',async()=>{
  const noCookie=harness(),req=request();delete req.headers.cookie;
  const denied=await noCookie.run(req);
  assert.equal(denied.statusCode,401);
  assert.deepEqual(noCookie.calls.paths,[]);
  const degraded=harness({rate:false}),r=await degraded.run();
  assert.equal(r.statusCode,503);
  assert.deepEqual(degraded.calls.paths,[]);
  for(const opts of [
    {dbReply:null},{dbReply:{}},{dbReply:[]},
    {dbReply:{...proof,role:'academic_auditor'}},
    {dbReply:{...proof,actorId:'not-uuid'}},
    {dbReply:{...proof,masterEpoch:-1}},
    {dbReply:{...proof,extra:true}},
    {dbStatus:500},{throwDb:true},
  ]){
    const out=await harness(opts).run();
    assert.equal(out.statusCode,opts.dbReply===null?401:503,
      JSON.stringify({opts,body:out.body}));
    assert.notEqual(out.body.success,true);
  }
});
test('M-130 browser client default-off and typo mode never invoke network or legacy admin API',async()=>{
  assert.equal(staffStudentUiRequested({}),false);
  assert.equal(staffStudentUiRequested({VITE_JG_STAFF_STUDENT_UI_MODE:'typo'}),true);
  for(const env of [{},{VITE_JG_STAFF_STUDENT_UI_MODE:'typo'}]){
    let called=0;
    const opts={env,fetchImpl:async()=>{called++;throw Error('network forbidden')}};
    for(const action of [
      ()=>listPreviewStaffStudents({limit:1,...opts}),
      ()=>readPreviewStaffStudent(ID,opts),
      ()=>updatePreviewStaffStudent(ID,{name:LIST.name,code:LIST.code,
        level:'SD',category:'Independent',displayAll:true},5,opts),
      ()=>changePreviewStaffStudentStatus(ID,false,5,opts),
    ])await assert.rejects(action,e=>e.code==='STAFF_STUDENT_UI_DISABLED');
    assert.equal(called,0);
  }
});
test('M-130 browser API bootstraps afresh for list/detail/update/status with exact CAS, never stores csrf',async()=>{
  const h=clientFetch(),opts={env:{VITE_JG_STAFF_STUDENT_UI_MODE:'preview'},
    fetchImpl:h.fetchImpl};
  const list=await listPreviewStaffStudents({limit:1,...opts});
  assert.deepEqual(list.students,[LIST]);
  const detail=await readPreviewStaffStudent(ID,opts);
  assert.deepEqual(detail,{student:RECORD,expectedRevision:5});
  const update=await updatePreviewStaffStudent(ID,{
    name:LIST.name,code:LIST.code,level:'SD',
    category:'Independent',displayAll:true},5,opts);
  assert.deepEqual(update,RECORD);
  const status=await changePreviewStaffStudentStatus(ID,false,5,opts);
  assert.equal(status.isActive,false);
  assert.deepEqual(h.calls.map(x=>x.path),[
    '/api/admin/staff-student-bootstrap','/api/admin/students?limit=1',
    '/api/admin/staff-student-bootstrap','/api/admin/students/'+ID,
    '/api/admin/staff-student-bootstrap','/api/admin/students/'+ID,
    '/api/admin/staff-student-bootstrap','/api/admin/students/'+ID+'/status',
  ]);
  assert.equal(h.calls.filter(c=>c.path.includes('bootstrap')).length,4);
  assert.equal(JSON.stringify(list).includes('csrfToken'),false);
  assert.equal(JSON.stringify(detail).includes('csrfToken'),false);
});
test('M-130 stale CAS, missing bootstrap and invalid input never retry writes or leak actor',async()=>{
  for(const type of ['boot','conflict']){
    const h=clientFetch({badBoot:type==='boot',conflict:type==='conflict'});
    await assert.rejects(()=>updatePreviewStaffStudent(ID,{
      name:LIST.name,code:LIST.code,level:'SD',
      category:'Independent',displayAll:true},5,{
        env:{VITE_JG_STAFF_STUDENT_UI_MODE:'preview'},
        fetchImpl:h.fetchImpl,
      }),e=>e.status===(type==='boot'?401:409));
    assert.equal(h.calls.length,type==='boot'?1:2);
    assert.equal(h.calls.filter(x=>x.options.method==='PATCH').length,
      type==='boot'?0:1);
  }
  const h=clientFetch();
  const opts={env:{VITE_JG_STAFF_STUDENT_UI_MODE:'preview'},
    fetchImpl:h.fetchImpl};
  for(const op of [
    ()=>listPreviewStaffStudents({limit:51,...opts}),
    ()=>listPreviewStaffStudents({limit:1,cursor:'bad',...opts}),
    ()=>readPreviewStaffStudent('not-a-uuid',opts),
    ()=>updatePreviewStaffStudent(ID,{name:' x ',code:'bad'},5,opts),
    ()=>changePreviewStaffStudentStatus(ID,'false',5,opts),
    ()=>changePreviewStaffStudentStatus(ID,false,-1,opts),
  ])await assert.rejects(op,e=>e.status===422);
  assert.equal(h.calls.length,0);
});
test('M-130 wiring isolates staff page from legacy admin and keeps release gates blocked',()=>{
  const entry=read('../src/main.jsx');
  const ui=read('../src/features/admin/students/StaffStudentPreviewPage.jsx');
  const client=read('../src/features/admin/students/staffStudentPreviewApi.js');
  const api=read('../server/api/router.js');
  const bootstrap=read('../server/api/_lib/staffStudentBootstrapM130.js');
  const wrapper=read('../server/api/admin/staff-student-bootstrap.js');
  const m128=read('../server/api/_lib/staffStudentReadM128.js');
  const m129=read('../server/api/_lib/staffStudentListM129.js');
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.match(entry,/pathname === '\/staff-preview\/students'/);
  assert.match(entry,/<StaffStudentPreviewPage/);
  assert.doesNotMatch(ui,/useAdminSession|adminStudentApi|requireAdminSession/);
  assert.match(ui,/VITE_JG_STAFF_STUDENT_UI_MODE/);
  assert.match(ui,/confirmStatus/);
  assert.match(ui,/updatePreviewStaffStudent\(/);
  assert.match(ui,/changePreviewStaffStudentStatus\(/);
  assert.doesNotMatch(client,/localStorage|sessionStorage|document\.cookie|fetch\('\/api\/admin\/session/);
  assert.match(api,/staff-student-bootstrap/);
  assert.match(wrapper,/executePreviewStaffStudentM130Bootstrap/);
  assert.match(bootstrap,/rpc\/m134_student_bootstrap_for_staff/);
  assert.match(m128,/origin===undefined/);
  assert.match(m129,/origin===undefined/);
  assert.ok(runner.indexOf('M-129 PASS:')<runner.indexOf('  # M-130:'));
  assert.ok(runner.indexOf('  # M-130:')<runner.indexOf('  # M-111 already restored'));
  assert.match(runner,/m130-staff-student-ui-postgrest\.test\.mjs/);
  assert.equal((read('./m130-staff-student-ui-postgrest.test.mjs')
    .match(/^test\('/gm)||[]).length,3);
  const pkg=JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['qa:offline'],/m130-staff-student-ui\.test\.mjs/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(g=>g.productionApproved).length,0);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(Boolean).length,0);
});
