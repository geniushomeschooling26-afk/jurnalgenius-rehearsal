import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {executePreviewStaffMasterBootstrap}
  from '../server/api/_lib/staffMasterPreviewBootstrap.js';
import {writePreviewMasterIfRequested,staffMasterPreviewUiRequested}
  from '../src/features/admin/shared/staffMasterPreviewWrite.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const origin='https://staff.jurnal.example';
const secret='M'.repeat(48);
const token=Buffer.alloc(32,72).toString('base64url');
const actor='47000000-0000-4000-8000-000000000001';
const id='10000000-0000-4000-8000-000000000071';
const requestId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const preview={
  JG_STAFF_MASTER_CUTOVER:'preview',
  VERCEL_ENV:'preview',
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+ 'Z'.repeat(40),
  JG_STAFF_MASTER_ORIGIN:origin,
  JG_STAFF_MASTER_CSRF_SECRET:secret,
};
function req(headers={},url='/api/admin/staff-master-bootstrap'){
  return {method:'GET',url,headers:{
    host:'staff.jurnal.example','sec-fetch-site':'same-origin',
    cookie:STAFF_SESSION_COOKIE+'='+token,
    ...headers,
  }};
}
function res(){
  const values=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){values.set(k.toLowerCase(),v);},
    getHeader(k){return values.get(k.toLowerCase());},
    status(s){this.statusCode=s;return this;},
    json(o){this.body=o;this.headersSent=true;this.writableEnded=true;
      return this;}
  };
}
function environment({env={},role='academic_admin',session=true,
  epoch=7,badRate=false,failEpoch=false,failStore=false}={}){
  const calls={session:0,epoch:0,rate:0};
  const rest=async(path,options)=>{
    if(path==='rpc/m112_resolve_staff_session'){
      calls.session++;
      assert.equal(options.method,'POST');
      assert.equal(JSON.parse(options.body).p_digest,
        staffSessionDigestFromRequest(req()));
      return {status:failStore?503:200,ok:!failStore,
        json:async()=>session?{staffId:actor,role}:null};
    }
    if(path==='m082_master_epoch?id=eq.1&select=revision'){
      calls.epoch++;
      assert.equal(options.method,'GET');
      return {status:failEpoch?503:200,ok:!failEpoch,
        json:async()=>[{revision:epoch}]};
    }
    throw Error('M115_UNEXPECTED_SUPABASE_PATH');
  };
  const limiter=async(r,s)=>{calls.rate++;if(badRate)
    s.setHeader('X-RateLimit-Degraded','1');return true;};
  const run=async(request=req())=>{
    const result=res();
    await executePreviewStaffMasterBootstrap(request,result,{
      env:{...preview,...env},rest,limiter});
    return result;
  };
  return {run,calls};
}

test('M-115 bootstrap disabled in Production and without explicit Preview switch; no DB',async()=>{
  for(const change of [
    {JG_STAFF_MASTER_CUTOVER:''},
    {JG_STAFF_MASTER_CUTOVER:'typo'},
    {VERCEL_ENV:'production'},
    {SUPABASE_URL:'https://school.example'},
    {JG_STAFF_MASTER_ORIGIN:'http://staff.jurnal.example'},
    {JG_STAFF_MASTER_CSRF_SECRET:'short'},
  ]){
    const h=environment({env:change}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(r.body));
    assert.deepEqual(h.calls,{session:0,epoch:0,rate:0});
  }
});

test('M-115 same-origin staff admin receives only csrf, role and exact epoch, never bearer or digest',async()=>{
  const h=environment(),r=await h.run();
  assert.equal(r.statusCode,200,JSON.stringify(r.body));
  assert.deepEqual(r.body,{
    success:true,role:'academic_admin',expectedEpoch:7,
    csrfToken:makeStaffSessionCsrfToken(req(),{secret}),
  });
  assert.deepEqual(h.calls,{session:1,epoch:1,rate:1});
  assert.equal(r.getHeader('Cache-Control'),'no-store, private');
  assert.doesNotMatch(JSON.stringify(r.body),new RegExp(token));
  assert.doesNotMatch(JSON.stringify(r.body),
    new RegExp(staffSessionDigestFromRequest(req())));
});

test('M-115 cross-site, wrong host, query, body, no cookie denied before source reads',async()=>{
  const h=environment();
  for(const changed of [
    req({'sec-fetch-site':'cross-site'}),
    req({host:'evil.example'}),
    req({origin:'https://evil.example'}),
    req({},'/api/admin/staff-master-bootstrap?x=1'),
    req({cookie:''}),
    {...req(),method:'POST'},
    req({'sec-fetch-mode':'navigate'}),
  ]){
    const r=await h.run(changed);
    assert.ok([401,403,404,405].includes(r.statusCode),
      JSON.stringify(r.body));
  }
  assert.deepEqual(h.calls,{session:0,epoch:0,rate:0});
});

test('M-115 auditor, expired session, rate degradation, malformed epoch, DB outage deny',async()=>{
  const setups=[
    [{role:'academic_auditor'},401,0],
    [{session:false},401,0],
    [{badRate:true},503,0],
    [{failStore:true},503,0],
    [{failEpoch:true},503,1],
    [{epoch:'not-number'},503,1],
    [{epoch:'9007199254740993'},503,1],
  ];
  for(const [setup,status,epochCount] of setups){
    const h=environment(setup),r=await h.run();
    assert.equal(r.statusCode,status,JSON.stringify(r.body));
    assert.equal(h.calls.epoch,epochCount);
  }
});

test('M-115 UI disabled by default, typo mode cannot fallback to direct legacy write',async()=>{
  assert.equal(staffMasterPreviewUiRequested({}),false);
  assert.equal(staffMasterPreviewUiRequested({
    VITE_JG_STAFF_MASTER_UI_MODE:'preview'}),true);
  let calls=0;const fetchImpl=async()=>{calls++;throw Error('network called')};
  const opts={env:{},fetchImpl,newId:()=>requestId};
  assert.equal(await writePreviewMasterIfRequested(
    '/api/admin/teachers','POST',{name:'Guru',code:'guru'},opts),null);
  assert.equal(calls,0);
  await assert.rejects(()=>writePreviewMasterIfRequested(
    '/api/admin/teachers','POST',{name:'Guru',code:'guru'},{
      ...opts,env:{VITE_JG_STAFF_MASTER_UI_MODE:'invalid'}}),
    e=>e.code==='STAFF_MASTER_UI_DISABLED');
  assert.equal(calls,0);
});

test('M-115 UI Preview performs exactly one bootstrap GET and one POST with CAS and CSRF',async()=>{
  const calls=[];
  const fetchImpl=async(path,options)=>{
    calls.push({path,options});
    if(path==='/api/admin/staff-master-bootstrap')
      return {ok:true,status:200,json:async()=>({
        success:true,csrfToken:'P'.repeat(43),
        expectedEpoch:7,role:'academic_admin'})};
    if(path==='/api/admin/teachers'){
      const body=JSON.parse(options.body);
      assert.deepEqual(body,{
        name:'Guru Baru',code:'Guru Baru',
        expectedEpoch:7,requestId,
      });
      assert.equal(options.headers['X-JG-Staff-CSRF'],'P'.repeat(43));
      return {ok:true,status:201,json:async()=>({
        success:true,teacher:{id}})};
    }
    throw Error('unexpected request');
  };
  const result=await writePreviewMasterIfRequested(
    '/api/admin/teachers','POST',{
      name:'Guru Baru',code:'Guru Baru',actorId:'SHOULD_NOT_PASS'
    },{
      env:{VITE_JG_STAFF_MASTER_UI_MODE:'preview'},
      fetchImpl,newId:()=>requestId,
    });
  assert.equal(result.teacher.id,id);
  assert.deepEqual(calls.map(x=>x.path),[
    '/api/admin/staff-master-bootstrap','/api/admin/teachers',
  ]);
  for(const call of calls){
    assert.equal(call.options.credentials,'same-origin');
    assert.equal(call.options.cache,'no-store');
  }
});

test('M-115 UI failed bootstrap, stale CAS and wrong role never retry or bypass',async()=>{
  for(const [bootstrapStatus,writeStatus] of [
    [401,200],[503,200],[200,409],
  ]){
    const calls=[];
    const fetchImpl=async(path)=>{
      calls.push(path);
      if(path==='/api/admin/staff-master-bootstrap')
        return {ok:bootstrapStatus===200,status:bootstrapStatus,
          json:async()=>bootstrapStatus===200?{
            success:true,csrfToken:'P'.repeat(43),expectedEpoch:7,
            role:'academic_admin'
          }:{success:false,error:{code:'SESSION_DENIED'}}};
      return {ok:writeStatus===200,status:writeStatus,
        json:async()=>({success:false,error:{code:'VERSION_CONFLICT'}})};
    };
    await assert.rejects(()=>writePreviewMasterIfRequested(
      '/api/admin/subjects/'+id+'/status','PATCH',{isActive:false},{
        env:{VITE_JG_STAFF_MASTER_UI_MODE:'preview'},
        fetchImpl,newId:()=>requestId,
      }));
    assert.equal(calls.length,bootstrapStatus===200?2:1);
  }
});

test('M-115 six actual UI methods use optional bridge; server/SQL release gates remain blocked',()=>{
  const a=read('../src/features/admin/teachers/adminTeacherApi.js');
  const b=read('../src/features/admin/subjects/adminSubjectApi.js');
  const endpoint=read('../server/api/admin/staff-master-bootstrap.js');
  const helper=read('../server/api/_lib/staffMasterPreviewBootstrap.js');
  const docs=read('../docs/counselor-reports/m115-staff-master-ui-bootstrap.md');
  const packageJson=JSON.parse(read('../package.json'));
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  for(const src of [a,b]){
    assert.equal((src.match(/writePreviewMasterIfRequested\(/g)||[]).length,3);
    assert.match(src,/if\(preview!==null\)return preview/);
    assert.match(src,/credentials: 'same-origin'/);
  }
  assert.match(endpoint,/executePreviewStaffMasterBootstrap/);
  assert.match(helper,/staffMasterPreviewEnvironmentReady/);
  assert.match(helper,/m082_master_epoch\?id=eq\.1&select=revision/);
  assert.match(helper,/m112_resolve_staff_session/);
  assert.doesNotMatch(helper,/SUPABASE_SECRET_KEY|staffSessionToken:/);
  assert.match(docs,/Production tetap BLOCKED/);
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(packageJson.scripts['qa:offline'].includes(
    'tests/m115-staff-master-ui-bootstrap.test.mjs'));
});
