import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  authorizeIndividualAcademicRequest,mintAcademicStaffCsrfToken,
  M048_ACADEMIC_ROUTE_POLICIES,
} from '../server/api/_lib/staffAcademicEndpointGuard.js';
import {
  makeStaffSessionCsrfToken,STAFF_SESSION_COOKIE,
} from '../server/api/_lib/staffIndividualSession.js';

const expectedOrigin='https://staging.example.test';
const csrfSecret='m048-test-csrf-dedicated-server-secret-123456789';
const uuid='48000000-0000-4000-8000-000000000048';
const adminId='48000000-0000-4000-8000-000000000001';
const auditorId='48000000-0000-4000-8000-000000000002';
const preview='/api/admin/student-report-preview';
const archives='/api/admin/report-draft-archives';
const exportPath=archives+'/'+uuid+'/export';
const review='/api/admin/counselor-reports/'+uuid+'/review';
const profile='/api/admin/student-profiles/'+uuid;
const attitudes='/api/admin/student-attitudes';
function createEnvironment(role='academic_admin'){
  const token=crypto.randomBytes(32).toString('base64url');
  const cookie=STAFF_SESSION_COOKIE+'='+token;
  const digest=crypto.createHash('sha256').update(
    'jurnalgenius:staff-session:v1:'+token).digest('hex');
  const actor={role,active:true,revoked:false};
  const store={calls:0,async resolve(value){
    this.calls++;
    if(value!==digest||!actor.active||actor.revoked)return null;
    return {staffId:role==='academic_admin'?adminId:auditorId,role:actor.role};
  }};
  return {actor,token,cookie,store};
}
function req({path=preview,method='GET',cookie,origin=expectedOrigin,
  fetchSite='same-origin',csrfToken,body={id:uuid},contentType,host}={}){
  return {url:path,method,body,headers:{
    ...(cookie?{cookie}:{}),
    ...(origin!==null?{origin}:{}),
    ...(fetchSite!==null?{'sec-fetch-site':fetchSite}:{}),
    ...(csrfToken!==undefined?{'x-jg-staff-csrf':csrfToken}:{}),
    ...(contentType?{'content-type':contentType}:{}),
    ...(host?{host}:{}),
  }};
}
function response(){
  const headers=new Map();
  return {statusCode:200,payload:undefined,
    setHeader(k,v){headers.set(k.toLowerCase(),v);return this;},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(value){this.payload=value;return this;},
  };
}
const limiter=async()=>true;
async function check(request,store,settings={}){
  const res=response();
  const principal=await authorizeIndividualAcademicRequest(request,res,{
    store,expectedOrigin,csrfSecret,rateLimiter:limiter,...settings,
  });
  return {res,principal};
}
function csrfFor(request){
  return makeStaffSessionCsrfToken(request,{secret:csrfSecret});
}

test('M-048 explicit route+method matrix: auditor only preview and archive-list GET',async()=>{
  const allowed=[
    [preview,'GET',true],[archives,'GET',true],[archives,'POST',false],
    [exportPath,'GET',false],[review,'POST',false],
    [profile,'GET',false],[profile,'PUT',false],
    [attitudes,'GET',false],[attitudes,'PUT',false],
  ];
  assert.equal(M048_ACADEMIC_ROUTE_POLICIES.length,6);
  for(const [path,method,auditorAllowed]of allowed){
    for(const role of ['academic_admin','academic_auditor']){
      const env=createEnvironment(role);
      const r=req({path,method,cookie:env.cookie,
        contentType:'application/json'});
      if(method!=='GET')r.headers['x-jg-staff-csrf']=csrfFor(r);
      const {res,principal}=await check(r,env.store);
      if(role==='academic_admin'||auditorAllowed){
        assert.equal(res.statusCode,200,path+method+role);
        assert.equal(principal?.role,role,path+method+role);
        assert.equal(principal?.staffId,role==='academic_admin'?adminId:auditorId);
        assert.ok(Object.isFrozen(principal));
      }else{
        assert.equal(principal,null);
        assert.equal(res.statusCode,403,path+method);
        assert.equal(res.payload.error.code,'STAFF_ROLE_FORBIDDEN');
      }
    }
  }
});

test('M-048 CSRF token is bound to session and minted only after current admin validation',async()=>{
  const admin=createEnvironment(),second=createEnvironment();
  const get=req({cookie:admin.cookie});
  const res=response();
  const minted=await mintAcademicStaffCsrfToken(get,res,{
    store:admin.store,expectedOrigin,csrfSecret,rateLimiter:limiter,
  });
  assert.match(minted,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(minted,csrfFor(get));
  assert.notEqual(minted,csrfFor(req({cookie:second.cookie})));
  const noAccess=createEnvironment('academic_auditor');
  assert.equal(await mintAcademicStaffCsrfToken(req({cookie:noAccess.cookie}),
    response(),{store:noAccess.store,expectedOrigin,csrfSecret,rateLimiter:limiter}),null);
  admin.actor.active=false;
  assert.equal(await mintAcademicStaffCsrfToken(get,response(),{
    store:admin.store,expectedOrigin,csrfSecret,rateLimiter:limiter,
  }),null);
});

test('M-048 unsafe requests require exact trusted Origin, same-origin Fetch Metadata, and bound CSRF',async()=>{
  const env=createEnvironment();
  const base=req({path:archives,method:'POST',cookie:env.cookie,
    contentType:'application/json'});
  const valid=csrfFor(base);
  const tamper=[
    {origin:null},
    {origin:'https://evil.example.test'},
    {origin:'null'},
    {origin:'http://staging.example.test'},
    {origin:'https://staging.example.test.evil.invalid'},
    {origin:'https://staging.example.test:444'},
    {fetchSite:'cross-site'},
    {fetchSite:'same-site'},
    {fetchSite:'none'},
  ];
  for(const change of tamper){
    const q=req({path:archives,method:'POST',cookie:env.cookie,
      contentType:'application/json',csrfToken:valid,...change,
      host:'staging.example.test'});
    const before=env.store.calls;
    const {res,principal}=await check(q,env.store);
    assert.equal(principal,null,JSON.stringify(change));
    assert.equal(res.statusCode,403,JSON.stringify(change));
    assert.equal(env.store.calls,before,'rejected before DB');
  }
  for(const altered of [undefined,'X'.repeat(43),valid.slice(0,-1)+'Z','',42]){
    const q=req({path:archives,method:'POST',cookie:env.cookie,
      contentType:'application/json',csrfToken:altered});
    const before=env.store.calls;
    const {res}=await check(q,env.store);
    assert.equal(res.statusCode,403);
    assert.equal(res.payload.error.code,'STAFF_CSRF_INVALID');
    assert.equal(env.store.calls,before);
  }
  const q=req({path:archives,method:'POST',cookie:env.cookie,
    contentType:'application/json',csrfToken:valid});
  const {principal}=await check(q,env.store);
  assert.equal(principal?.role,'academic_admin');
});

test('M-048 origin-only read without fetch-site metadata is blocked by default',async()=>{
  const env=createEnvironment();
  for(const change of [
    {origin:null,fetchSite:null},{origin:null,fetchSite:'cross-site'},
    {origin:'https://evil.example.test'},
    {origin:'null'}, {origin:expectedOrigin,fetchSite:'same-site'},
  ]){
    const before=env.store.calls;
    const {res}=await check(req({path:preview,cookie:env.cookie,...change}),env.store);
    assert.equal(res.statusCode,403,JSON.stringify(change));
    assert.equal(env.store.calls,before);
  }
  for(const fetchSite of ['same-origin','none']){
    const {principal}=await check(req({path:preview,cookie:env.cookie,
      origin:null,fetchSite}),env.store);
    assert.equal(principal?.role,'academic_admin');
  }
});

test('M-048 bad methods, route normalization and encoded slash are never authorized',async()=>{
  const env=createEnvironment();
  const paths=[
    '/api/admin/unlisted',
    '/api/admin/student-report-preview/',
    '/api/admin/student-report-preview/../report-draft-archives',
    '/api/admin/%73tudent-report-preview',
    '/api/admin/student-profiles/123',
    '/api/admin/report-draft-archives/'+uuid+'%2Fexport',
    '/api/admin//student-report-preview',
    '//evil.invalid/api/admin/student-report-preview',
    '/api/admin/academic-session',
    '/api/admin/login',
  ];
  for(const path of paths){
    const {res,principal}=await check(req({path,cookie:env.cookie}),env.store);
    assert.equal(principal,null,path);
    assert.equal(res.statusCode,404,path);
  }
  for(const method of ['HEAD','DELETE','OPTIONS','PATCH']){
    const {res}=await check(req({method,cookie:env.cookie}),env.store);
    assert.equal(res.statusCode,405,method);
  }
  assert.equal(env.store.calls,0,'no DB reads for unknown routes or methods');
});

test('M-048 writes reject non-JSON, massive bodies and malformed JSON values before any session read',async()=>{
  const env=createEnvironment(),get=req({cookie:env.cookie});
  const csrfToken=csrfFor(get);
  for(const [contentType,body,contentLength]of [
    ['application/x-www-form-urlencoded',{a:1},undefined],
    ['text/plain',{a:1},undefined],
    ['application/json;charset=invalid',{a:1},undefined],
    ['application/json',['array'],undefined],
    ['application/json',null,undefined],
    ['application/json',{material:'x'.repeat(5000)},undefined],
    ['application/json',{a:1},'99999999'],
    ['application/json',{a:1},'NaN'],
    ['application/json',{a:1n},undefined],
  ]){
    const request=req({path:archives,method:'POST',cookie:env.cookie,
      csrfToken,contentType,body});
    if(contentLength!==undefined)request.headers['content-length']=contentLength;
    const before=env.store.calls;
    const {res}=await check(request,env.store);
    assert.equal(res.statusCode,415,contentType);
    assert.equal(env.store.calls,before);
  }
});

test('M-048 unauthorized/missing cookie and roles fail closed before academic business logic',async()=>{
  const env=createEnvironment();
  const absent=await check(req({cookie:undefined}),env.store);
  assert.equal(absent.res.statusCode,401);
  assert.equal(absent.principal,null);
  env.actor.revoked=true;
  const revoked=await check(req({cookie:env.cookie}),env.store);
  assert.equal(revoked.res.statusCode,401);
  env.actor.revoked=false;
  env.actor.active=false;
  const inactive=await check(req({cookie:env.cookie}),env.store);
  assert.equal(inactive.res.statusCode,401);
  const fake=createEnvironment();
  const request=req({cookie:fake.cookie});
  const badStore={resolve:async()=>({staffId:adminId,role:'superadmin'})};
  const spoof=await check(request,badStore);
  assert.equal(spoof.res.statusCode,401);
});

test('M-048 fail-closed missing/failed rate limiter and DB outage',async()=>{
  const env=createEnvironment(),request=req({cookie:env.cookie});
  const failLimiter=await check(request,env.store,{rateLimiter:undefined});
  assert.equal(failLimiter.res.statusCode,503);
  assert.equal(failLimiter.res.payload.error.code,'STAFF_RATE_LIMIT_UNAVAILABLE');
  const degraded=await check(request,env.store,{
    rateLimiter:async(req,res)=>{res.setHeader('X-RateLimit-Degraded','1');return true;},
  });
  assert.equal(degraded.res.statusCode,503);
  const offline=await check(request,{resolve:async()=>{throw Error('offline');}});
  assert.equal(offline.res.statusCode,503);
  assert.equal(offline.res.payload.error.code,'STAFF_SESSION_STORE_UNAVAILABLE');
  const fakeOrigin=await check(request,env.store,{expectedOrigin:'https://evil.invalid'});
  assert.equal(fakeOrigin.res.statusCode,403);
  const missingOrigin=await check(request,env.store,{expectedOrigin:undefined});
  assert.equal(missingOrigin.res.statusCode,403);
});

test('M-048 gate sets private cache and anti-leak response headers',async()=>{
  const env=createEnvironment();
  const {res,principal}=await check(req({cookie:env.cookie}),env.store);
  assert.ok(principal);
  assert.equal(res.getHeader('Cache-Control'),'no-store, private');
  assert.equal(res.getHeader('Cross-Origin-Resource-Policy'),'same-origin');
  assert.equal(res.getHeader('X-Content-Type-Options'),'nosniff');
  assert.equal(res.getHeader('Referrer-Policy'),'no-referrer');
});

test('M-048 guard intentionally not wired into active legacy, student, or counselor endpoints',()=>{
  const paths=[
    '../server/api/admin/login.js',
    '../server/api/admin/academic-session.js',
    '../server/api/admin/student-report-preview.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/report-draft-archives/[id]/export.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
    '../server/api/admin/student-profiles/[id].js',
    '../server/api/admin/student-attitudes.js',
  ];
  for(const path of paths){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/staffAcademicEndpointGuard|authorizeIndividualAcademicRequest/,
      'M-048 must not expand live privileges without enrollment/rollout');
  }
});
