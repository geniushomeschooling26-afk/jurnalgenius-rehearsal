// M-118: rate-limiter RPC must explicitly approve OIDC auth, never fail open.
// All requests and stores are synthetic; no IdP, Supabase or school data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {
  startPreviewStaffOidc,callbackPreviewStaffOidc,logoutPreviewStaffOidc,
} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {
  STAFF_SESSION_COOKIE,makeStaffLogoutCsrfToken,
} from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const origin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';
const issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1';
const secret='C'.repeat(48);
const env={
  VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'z'.repeat(40),
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:origin,
  JG_STAFF_OIDC_ISSUER:issuer,
  JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize',
  JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',
  JG_STAFF_OIDC_CLIENT_ID:'jurnalgenius-staff-m118',
  // Nonempty pinned JWK structure is sufficient here because the rate
  // limiter must deny before any token verification/network exchange.
  JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[{kty:'RSA'}]}),
  JG_STAFF_MASTER_CSRF_SECRET:secret,
};
function response(){
  const headers=new Map();
  return {
    statusCode:200,body:null,headersSent:false,
    setHeader(name,value){headers.set(name.toLowerCase(),value);},
    getHeader(name){return headers.get(name.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(body){this.body=body;this.headersSent=true;return this;},
    end(){this.headersSent=true;return this;},
  };
}
function request(method,url,extra={}){
  return {method,url,headers:{
    host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app','sec-fetch-site':'same-origin',
    origin,...extra,
  }};
}
const options={scope:'m118-oidc',limit:10,windowSeconds:60,failClosed:true};
function stubLimiter(result,throwError=false){
  return (req,res,opts)=>enforceRateLimit(req,res,opts,{
    consumeRateLimitImpl:async()=>{
      if(throwError)throw Error('synthetic-rate-store-offline');
      return result;
    },
  });
}

test('M-118 explicit boolean allowed=true permits strict callers',async()=>{
  const r=response();
  const ok=await enforceRateLimit(request('GET','/'),r,options,{
    consumeRateLimitImpl:async()=>({allowed:true,limit:10,remaining:9}),
  });
  assert.equal(ok,true);
  assert.equal(r.getHeader('X-RateLimit-Degraded'),undefined);
  assert.equal(r.getHeader('X-RateLimit-Remaining'),'9');
});

test('M-118 explicit boolean allowed=false is denied with 429',async()=>{
  const r=response();
  const ok=await enforceRateLimit(request('GET','/'),r,options,{
    consumeRateLimitImpl:async()=>({
      allowed:false,limit:10,remaining:0,retryAfterSeconds:30,
    }),
  });
  assert.equal(ok,false);
  assert.equal(r.statusCode,429);
  assert.equal(r.body.error.code,'RATE_LIMITED');
  assert.equal(r.getHeader('Retry-After'),'30');
});

test('M-118 malformed RPC decisions and store outage never permit strict access',async()=>{
  for(const decision of [{},{allowed:null},{allowed:1},{allowed:'true'},
    {allowed:undefined},[],null,true]){
    const r=response();
    const allowed=await enforceRateLimit(request('GET','/'),r,options,{
      consumeRateLimitImpl:async()=>decision,
    });
    assert.equal(allowed,false,JSON.stringify(decision));
    assert.equal(r.getHeader('X-RateLimit-Degraded'),'1');
  }
  const r=response();
  assert.equal(await enforceRateLimit(request('GET','/'),r,options,{
    consumeRateLimitImpl:async()=>{throw Error('synthetic-outage');},
  }),false);
  assert.equal(r.getHeader('X-RateLimit-Degraded'),'1');
  // Shared legacy consumers retain their pre-existing fallback until the
  // separate migration of those endpoints is reviewed.
  const legacy=response();
  assert.equal(await enforceRateLimit(request('GET','/'),legacy,{
    scope:'legacy-non-oidc',limit:10,
  },{consumeRateLimitImpl:async()=>({})}),true);
});

test('M-118 start, callback and logout deny malformed limiter before side effects',async()=>{
  const calls={attempt:0,consume:0,fetch:0,revoke:0};
  const deps={
    env,limiter:stubLimiter({}),
    attemptStore:{
      async createIfAbsent(){calls.attempt++;return true;},
      async consumeOnce(){calls.consume++;return null;},
    },
    sessionStore:{async revoke(){calls.revoke++;return true;}},
    fetchImpl:async()=>{calls.fetch++;throw Error('network must not run');},
    nowMs:Date.parse('2026-11-08T03:00:00Z'),
  };
  const start=response();
  await startPreviewStaffOidc(
    request('GET','/api/admin/staff-oidc/start'),start,deps);
  assert.equal(start.statusCode,503);
  assert.equal(start.body.error.code,'STAFF_OIDC_LIMIT_UNAVAILABLE');
  assert.equal(start.getHeader('Set-Cookie'),undefined);

  const callback=response();
  await callbackPreviewStaffOidc(request('GET',
    '/api/admin/staff-oidc/callback?state='+'A'.repeat(43)
      +'&code=opaque-code&iss='+encodeURIComponent(issuer),{
      'sec-fetch-site':'cross-site',
      cookie:'jg_staff_oidc_attempt='+'B'.repeat(43),
    }),callback,deps);
  assert.equal(callback.statusCode,503);
  assert.equal(callback.body.error.code,'STAFF_OIDC_LIMIT_UNAVAILABLE');
  assert.match(callback.getHeader('Set-Cookie'),/Max-Age=0/);

  const logoutReq=request('POST','/api/admin/staff-oidc/logout',{
    cookie:STAFF_SESSION_COOKIE+'='+'S'.repeat(43),
  });
  logoutReq.headers['x-jg-staff-csrf']=makeStaffLogoutCsrfToken(logoutReq,{
    secret,
  });
  const logout=response();
  await logoutPreviewStaffOidc(logoutReq,logout,deps);
  assert.equal(logout.statusCode,503);
  assert.equal(logout.body.error.code,'STAFF_OIDC_LIMIT_UNAVAILABLE');
  assert.deepEqual(calls,{attempt:0,consume:0,fetch:0,revoke:0});
});

test('M-118 strict OIDC opt-in and shared legacy default preserved; release gates stay false',()=>{
  const code=read('../server/api/_lib/staffOidcPreviewRoutes.js');
  const limiter=read('../server/api/_lib/rateLimit.js');
  assert.ok(code.includes('scope,limit:10,windowSeconds:60,failClosed:true'));
  assert.ok(limiter.includes('RATE_LIMIT_INVALID_RESPONSE'));
  assert.ok(limiter.includes('return failClosed ? false : true;'));
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m118-staff-oidc-rate-failclosed.test.mjs'));
  assert.ok(read('../docs/counselor-reports/m118-staff-oidc-rate-failclosed.md')
    .includes('Production tetap BLOCKED'));
});
