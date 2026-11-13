import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';
import {STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken}
  from '../server/api/_lib/staffIndividualSession.js';
import {
  authorizeIndividualAcademicRequest,mintAcademicStaffCsrfToken,
} from '../server/api/_lib/staffAcademicEndpointGuard.js';

// Integration can reach ONLY 127.0.0.1 and the disposable CI PostgREST server.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32)
  throw new Error('M048_ONLY_EPHEMERAL_POSTGREST_ALLOWED');
const expectedOrigin='https://staging.example.test';
const csrfSecret='m048-synthetic-only-csrf-secret-123456789012345678';
const issuedAt=Math.floor(Date.now()/1000);
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const signed=encode({alg:'HS256',typ:'JWT'})+'.'+encode({
  role:'service_role',iat:issuedAt,exp:issuedAt+1800,
});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
async function rest(path,options={}){
  return fetch(base+'/'+path,{
    ...options,redirect:'manual',
    headers:{...options.headers,Authorization:'Bearer '+jwt},
  });
}
const store=makeStaffSessionStore({rest});
function result(){
  const h=new Map();
  return {statusCode:200,payload:undefined,
    setHeader(k,v){h.set(k.toLowerCase(),v);return this;},
    getHeader(k){return h.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.payload=v;return this;},
  };
}
function makeCookie(){
  const token=crypto.randomBytes(32).toString('base64url');
  return {cookie:STAFF_SESSION_COOKIE+'='+token,
    digest:crypto.createHash('sha256').update(
      'jurnalgenius:staff-session:v1:'+token).digest('hex')};
}
function request(cookie,url='/api/admin/student-report-preview',method='GET'){
  return {method,url,headers:{cookie,origin:expectedOrigin,
    'sec-fetch-site':'same-origin',
    ...(method==='GET'?{}:{'content-type':'application/json'})},
    body:{month:'2026-10',studentId:'48000000-0000-4000-8000-000000000048'}};
}
const limiter=async()=>true;
async function authorize(req){
  const res=result();
  const principal=await authorizeIndividualAcademicRequest(req,res,{
    store,expectedOrigin,csrfSecret,rateLimiter:limiter,
  });
  return {principal,res};
}
const admin='47000000-0000-4000-8000-000000000001';
const auditor='47000000-0000-4000-8000-000000000002';

test('M-048 real PostgREST role separation + csrf + revocation',async()=>{
  const a=makeCookie(),b=makeCookie();
  assert.equal(await store.issue(a.digest,admin),true);
  assert.equal(await store.issue(b.digest,auditor),true);
  let q=request(a.cookie);
  let outcome=await authorize(q);
  assert.equal(outcome.res.statusCode,200);
  assert.deepEqual(outcome.principal,{staffId:admin,role:'academic_admin'});
  const csrf=await mintAcademicStaffCsrfToken(q,result(),{
    store,expectedOrigin,csrfSecret,rateLimiter:limiter,
  });
  assert.match(csrf,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(csrf,makeStaffSessionCsrfToken(q,{secret:csrfSecret}));

  q=request(a.cookie,'/api/admin/report-draft-archives','POST');
  q.headers['x-jg-staff-csrf']=csrf;
  outcome=await authorize(q);
  assert.equal(outcome.res.statusCode,200);
  assert.equal(outcome.principal.staffId,admin);

  q=request(b.cookie);
  outcome=await authorize(q);
  assert.equal(outcome.res.statusCode,200);
  assert.equal(outcome.principal.role,'academic_auditor');
  const canView=await authorize(request(b.cookie,'/api/admin/report-draft-archives'));
  assert.equal(canView.res.statusCode,200);
  const noExport=await authorize(request(b.cookie,
    '/api/admin/report-draft-archives/48000000-0000-4000-8000-000000000048/export'));
  assert.equal(noExport.principal,null);
  assert.equal(noExport.res.statusCode,403);
  const write=request(b.cookie,'/api/admin/report-draft-archives','POST');
  write.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(write,{secret:csrfSecret});
  const denied=await authorize(write);
  assert.equal(denied.res.statusCode,403);
  assert.equal(denied.res.payload.error.code,'STAFF_ROLE_FORBIDDEN');
  const noMint=await mintAcademicStaffCsrfToken(request(b.cookie),result(),{
    store,expectedOrigin,csrfSecret,rateLimiter:limiter,
  });
  assert.equal(noMint,null);

  assert.equal(await store.revoke(a.digest),true);
  const revoked=await authorize(request(a.cookie));
  assert.equal(revoked.principal,null);
  assert.equal(revoked.res.statusCode,401);
  const stillAuditor=await authorize(request(b.cookie));
  assert.equal(stillAuditor.principal.role,'academic_auditor');
  assert.equal(await store.revoke(b.digest),true);
});

test('M-048 live PostgREST guard fails closed on broken/disabled session',async()=>{
  const unknown=makeCookie();
  const missing=await authorize(request(unknown.cookie));
  assert.equal(missing.principal,null);
  assert.equal(missing.res.statusCode,401);
  const invalid=await authorize({...request(unknown.cookie),headers:{
    cookie:unknown.cookie,
    origin:'https://attacker.invalid','sec-fetch-site':'cross-site',
  }});
  assert.equal(invalid.res.statusCode,403);
  const secretless=await authorizeIndividualAcademicRequest(
    request(unknown.cookie,'/api/admin/student-attitudes','PUT'),
    result(),{store,expectedOrigin,csrfSecret,rateLimiter:limiter});
  assert.equal(secretless,null);
});
