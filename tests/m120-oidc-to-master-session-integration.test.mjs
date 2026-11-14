// M-120: OIDC-issued session -> M-112 resolver -> M-115 master bootstrap.
// Real dormant HTTP handlers; synthetic IdP, staff directory, session and SQL
// replies only. No external requests and NO school database operations.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  startPreviewStaffOidc,callbackPreviewStaffOidc,logoutPreviewStaffOidc,
} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {executePreviewStaffMasterBootstrap}
  from '../server/api/_lib/staffMasterPreviewBootstrap.js';
import {
  staffSessionDigestFromRequest,makeStaffSessionCsrfToken,makeStaffLogoutCsrfToken,
} from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const now=Date.parse('2026-11-08T03:00:00Z');
const appOrigin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';
const issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1';
const staffId='47000000-0000-4000-8000-000000000001';
const subject='staff-m120';
const clientId='jurnalgenius-staff-m120';
const provider='oidc:'+crypto.createHash('sha256')
  .update(issuer+'\0'+subject).digest('hex');
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk=publicKey.export({format:'jwk'});
const env={
  VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'Z'.repeat(40),
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_MASTER_CUTOVER:'preview',
  JG_STAFF_OIDC_APP_ORIGIN:appOrigin,JG_STAFF_MASTER_ORIGIN:appOrigin,
  JG_STAFF_MASTER_CSRF_SECRET:'C'.repeat(48),
  JG_STAFF_OIDC_ISSUER:issuer,
  JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize',
  JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',
  JG_STAFF_OIDC_CLIENT_ID:clientId,
  JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[
    {kty:'RSA',kid:'m120-key',alg:'RS256',n:jwk.n,e:jwk.e},
  ]}),
};
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;},
    end(){this.headersSent=true;this.writableEnded=true;return this;},
  };
}
function request(path,{method='GET',cookie='',site='same-origin',
  origin=null}={}){
  const headers={host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app','sec-fetch-site':site};
  if(cookie)headers.cookie=cookie;
  if(origin)headers.origin=origin;
  return {method,url:path,headers};
}
function jwt(nonce){
  const parts=[
    {alg:'RS256',kid:'m120-key',typ:'JWT'},
    {iss:issuer,sub:subject,aud:clientId,nonce,
      iat:Math.floor(now/1000)-20,exp:Math.floor(now/1000)+300},
  ].map(value=>Buffer.from(JSON.stringify(value)).toString('base64url'));
  const signed=parts.join('.');
  return signed+'.'+crypto.sign('RSA-SHA256',Buffer.from(signed),privateKey)
    .toString('base64url');
}
function harness(){
  const attempts=new Map(),sessions=new Map();
  const identity={active:true,role:'academic_admin',authEpoch:0};
  const calls={attempt:0,token:0,directory:0,issue:0,resolve:0,
    epoch:0,revoke:0,rate:0};
  const attemptStore={
    async createIfAbsent(record){
      calls.attempt++;
      if(attempts.has(record.stateDigest))return false;
      attempts.set(record.stateDigest,record);return true;
    },
    async consumeOnce({stateDigest,bindingDigest}){
      const record=attempts.get(stateDigest);
      if(!record||record.bindingDigest!==bindingDigest)return null;
      attempts.delete(stateDigest);return record;
    },
  };
  const sessionStore={
    async issue(digest,id){
      calls.issue++;
      assert.match(digest,/^[a-f0-9]{64}$/);
      if(id!==staffId||sessions.has(digest))return false;
      sessions.set(digest,{id,role:identity.role,authEpoch:identity.authEpoch,
        revoked:false});return true;
    },
    async revoke(digest){
      calls.revoke++;
      const record=sessions.get(digest);
      if(!record||record.revoked)return false;
      record.revoked=true;return true;
    },
  };
  const rest=async(path,options)=>{
    if(path==='rpc/m138_lookup_staff'){
      calls.directory++;
      assert.deepEqual(JSON.parse(options.body),{p_provider_subject:provider});
      return {status:200,ok:true,json:async()=>({
        id:staffId,provider_subject:provider,role:'academic_admin',
        active:true,
      })};
    }
    if(path==='rpc/m112_resolve_staff_session'){
      calls.resolve++;
      const {p_digest}=JSON.parse(options.body);
      assert.match(p_digest,/^[a-f0-9]{64}$/);
      const record=sessions.get(p_digest);
      const allowed=record&&!record.revoked&&identity.active
        &&record.role===identity.role&&record.authEpoch===identity.authEpoch;
      return {status:200,ok:true,json:async()=>allowed
        ?{staffId:record.id,role:identity.role}:null};
    }
    if(path==='m082_master_epoch?id=eq.1&select=revision'){
      calls.epoch++;
      return {status:200,ok:true,json:async()=>[{revision:7}]};
    }
    throw Error('M120_UNEXPECTED_DB_CALL');
  };
  const limiter=async()=>{calls.rate++;return true;};
  const deps={env,rest,attemptStore,sessionStore,limiter,nowMs:now};
  async function login(override=env){
    const start=response();
    await startPreviewStaffOidc(request('/api/admin/staff-oidc/start'),
      start,{...deps,env:override});
    if(start.statusCode!==302)return {start};
    const u=new URL(start.getHeader('Location'));
    const nonce=u.searchParams.get('nonce'),state=u.searchParams.get('state');
    const binding=start.getHeader('Set-Cookie').split(';')[0];
    const callback=request('/api/admin/staff-oidc/callback?state='+
      encodeURIComponent(state)+'&code=m120-opaque-code&iss='+
      encodeURIComponent(issuer),{site:'cross-site',cookie:binding});
    const result=response();
    const fetchImpl=async url=>{
      calls.token++;
      assert.equal(url,issuer+'/oauth/token');
      return new Response(JSON.stringify({
        token_type:'Bearer',access_token:'m120-synthetic-access-token',
        id_token:jwt(nonce),
      }),{status:200,headers:{'content-type':'application/json'}});
    };
    await callbackPreviewStaffOidc(callback,result,{
      ...deps,env:override,nowMs:now+1000,fetchImpl,
    });
    return {start,callback:result,
      cookie:Array.isArray(result.getHeader('Set-Cookie'))
        ?result.getHeader('Set-Cookie')[1].split(';')[0]:null};
  }
  async function bootstrap(cookie,override=env){
    const res=response();
    const req=request('/api/admin/staff-master-bootstrap',{cookie});
    await executePreviewStaffMasterBootstrap(req,res,{
      env:override,rest,limiter,
    });
    return {res,req};
  }
  async function logout(cookie,{csrf=null,override=env}={}){
    const req=request('/api/admin/staff-oidc/logout',{
      method:'POST',cookie,origin:appOrigin,
    });
    req.headers['x-jg-staff-csrf']=csrf===null
      ?makeStaffLogoutCsrfToken(req,{
        secret:override.JG_STAFF_MASTER_CSRF_SECRET,
      }):csrf;
    const res=response();
    await logoutPreviewStaffOidc(req,res,{...deps,env:override});
    return res;
  }
  return {identity,calls,attempts,sessions,login,bootstrap,logout};
}

test('M-120 actual OIDC callback cookie resolves in M-115 master bootstrap',async()=>{
  const h=harness(),logged=await h.login();
  assert.equal(logged.callback.statusCode,303,
    JSON.stringify(logged.callback.body));
  assert.match(logged.cookie,/^__Host-jg_staff_session=[A-Za-z0-9_-]{43}$/);
  assert.equal(h.calls.issue,1);
  const result=await h.bootstrap(logged.cookie);
  assert.equal(result.res.statusCode,200,JSON.stringify(result.res.body));
  assert.equal(result.res.getHeader('Cache-Control'),'no-store, private');
  assert.deepEqual(result.res.body,{
    success:true,role:'academic_admin',expectedEpoch:7,
    csrfToken:makeStaffSessionCsrfToken(result.req,{
      secret:env.JG_STAFF_MASTER_CSRF_SECRET,
    }),
  });
  const digest=staffSessionDigestFromRequest(result.req);
  assert.equal(h.sessions.has(digest),true);
  assert.equal(h.calls.resolve,1);
  assert.equal(h.calls.epoch,1);
  assert.equal(h.calls.token,1);
  assert.equal(h.calls.directory,1);
  assert.equal(h.attempts.size,0);
  assert.doesNotMatch(JSON.stringify(result.res.body),
    /__Host-jg_staff_session|m120-synthetic-access-token|sessionDigest/);
});

test('M-120 logout CSRF checks, revokes actual session then bootstrap denies',async()=>{
  const h=harness(),logged=await h.login();
  assert.equal(logged.callback.statusCode,303);
  const before=await h.bootstrap(logged.cookie);
  assert.equal(before.res.statusCode,200);
  const blocked=await h.logout(logged.cookie,{csrf:'A'.repeat(43)});
  assert.equal(blocked.statusCode,403);
  assert.equal(h.calls.revoke,0);
  const wrongPurpose=await h.logout(logged.cookie,{csrf:before.res.body.csrfToken});
  assert.equal(wrongPurpose.statusCode,403);
  assert.equal(h.calls.revoke,0);
  const revoked=await h.logout(logged.cookie);
  assert.equal(revoked.statusCode,200);
  assert.equal(revoked.body.authenticated,false);
  assert.equal(h.calls.revoke,1);
  assert.match(revoked.getHeader('Set-Cookie'),/Max-Age=0/);
  const after=await h.bootstrap(logged.cookie);
  assert.equal(after.res.statusCode,401);
  assert.equal(h.calls.epoch,1,'revoked bearer cannot reach master epoch GET');
});

test('M-120 inactive, changed-role and stale-epoch staff cannot bootstrap',async()=>{
  for(const mutate of [
    identity=>{identity.active=false;},
    identity=>{identity.role='academic_auditor';identity.authEpoch++;},
    identity=>{identity.authEpoch++;},
  ]){
    const h=harness(),logged=await h.login();
    assert.equal(logged.callback.statusCode,303);
    mutate(h.identity);
    const bad=await h.bootstrap(logged.cookie);
    assert.equal(bad.res.statusCode,401,JSON.stringify(bad.res.body));
    assert.equal(h.calls.epoch,0);
    assert.equal(h.calls.issue,1);
  }
});

test('M-120 both Preview switches reject mismatched origins before any I/O',async()=>{
  for(const changed of [
    {JG_STAFF_MASTER_ORIGIN:'https://other.example'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://other.example'},
    {VERCEL_ENV:'production'},
    {SUPABASE_URL:'https://production.example'},
  ]){
    const h=harness(),badEnv={...env,...changed};
    const logged=await h.login(badEnv);
    assert.equal(logged.start.statusCode,503,JSON.stringify(changed));
    const bootstrap=await h.bootstrap(
      '__Host-jg_staff_session='+'X'.repeat(43),badEnv);
    assert.equal(bootstrap.res.statusCode,503);
    assert.deepEqual(h.calls,{
      attempt:0,token:0,directory:0,issue:0,resolve:0,
      epoch:0,revoke:0,rate:0,
    });
  }
});

test('M-120 M-047/M-112 digest continuity is test-only; release gates remain closed',()=>{
  const oidc=read('../server/api/_lib/staffOidcPreviewRoutes.js');
  const master=read('../server/api/_lib/staffMasterPreviewCutover.js');
  const resolverSql=read('./fixtures/m112-staff-master-cookie-bridge.sql');
  const sessionSql=read('./fixtures/m047-staff-sessions.sql');
  assert.match(oidc,/env\.JG_STAFF_MASTER_ORIGIN!==env\.JG_STAFF_OIDC_APP_ORIGIN/);
  assert.match(master,/env\.JG_STAFF_OIDC_APP_ORIGIN!==env\.JG_STAFF_MASTER_ORIGIN/);
  assert.match(resolverSql,/from public\.m047_staff_sessions t/);
  assert.match(resolverSql,/t\.auth_epoch=s\.m047_auth_epoch/);
  assert.match(sessionSql,/create table public\.m047_staff_sessions/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m120-oidc-to-master-session-integration.test.mjs'));
  assert.ok(read('../docs/counselor-reports/m120-oidc-to-master-session-integration.md')
    .includes('Production tetap BLOCKED'));
});
