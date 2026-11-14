import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import handler from '../api/index.js';
import {resolveApiRoute} from '../server/api/router.js';
import {bootstrapPreviewStaffLogout,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {makeStaffSessionCsrfToken,makeStaffLogoutCsrfToken,staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {logoutStaffPreview,staffOidcUiEnabled,STAFF_LOGIN_PATH} from '../src/features/admin/students/staffOidcPreviewUiApi.js';

const origin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app',issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1';
const actor='47000000-0000-4000-8000-000000000001';
const secret='M133-synthetic-only-logout-secret-'.repeat(2);
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk=publicKey.export({format:'jwk'});
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'Q'.repeat(40),
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:origin,
  JG_STAFF_OIDC_ISSUER:issuer,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize',
  JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',JG_STAFF_OIDC_CLIENT_ID:'m133-staff-synthetic',
  JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[{...jwk,kid:'m133-key',alg:'RS256'}]}),
  JG_STAFF_MASTER_CSRF_SECRET:secret,
};
const routeNames=['admin/staff-oidc/start','admin/staff-oidc/callback',
  'admin/staff-oidc/logout','admin/staff-oidc/logout-bootstrap',
  'admin/staff-master-bootstrap','admin/staff-student-bootstrap'];
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},getHeader(k){return headers.get(k.toLowerCase());},
    status(n){this.statusCode=n;return this;},
    json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;},
    end(){this.headersSent=true;this.writableEnded=true;return this;}};
}
function req(route,{method='GET',url='/api/'+route,cookie,headers={},query={}}={}){
  return {method,url,query:{route,...query},headers:{host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app',
    'sec-fetch-site':'same-origin',...(cookie?{cookie}:{}),...headers}};
}
async function dispatch(route,opts={}){
  const out=response();await handler(req(route,opts),out);return out;
}
const cookie='__Host-jg_staff_session='+Buffer.alloc(32,7).toString('base64url');
const uiEnv={VITE_JG_STAFF_STUDENT_UI_MODE:'preview',VITE_JG_STAFF_OIDC_UI_MODE:'preview'};
async function isolatedEnv(overrides,fn){
  const keys=new Set([...Object.keys(env),...Object.keys(overrides)]);
  const saved=Object.fromEntries([...keys].map(k=>[k,process.env[k]]));
  for(const k of keys){const v=overrides[k];if(v===undefined)delete process.env[k];else process.env[k]=v;}
  const original=globalThis.fetch;
  try{return await fn();}finally{
    globalThis.fetch=original;
    for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
}
test('M-133 consolidated router registers six guarded routes; default OFF never reaches network',async()=>{
  await isolatedEnv({},async()=>{
    globalThis.fetch=async()=>{throw Error('unexpected network');};
    for(const route of routeNames){
      assert.ok(resolveApiRoute(route)?.handler);
      const opts=route.endsWith('/callback')?{url:'/api/'+route+'?state='+'A'.repeat(43)+'&code=code'}:{};
      const r=await dispatch(route,opts);assert.equal(r.statusCode,503,route);
    }
  });
});
test('M-133 exact original route rejects aliases, rewritten direct index, duplicate/forged query before handler',async()=>{
  const r='admin/staff-oidc/callback',p='/api/'+r;
  const good='?state='+'A'.repeat(43)+'&code=test';
  for(const opts of [
    {url:'/api/index?route='+r+good},{url:p+'/'+good},
    {url:p+good+'&code=other'},{url:p+good+'&route='+r},
    {url:p+good+'&returnTo=https://evil.example'},
    {url:p+'?state=%zz&code=test'},{url:p+good,query:{code:'forged'}},
    {url:'/api/admin/staff-oidc/%63allback'+good},
    {url:'https://evil.example'+p+good},
  ]){
    const response=await dispatch(r,opts);assert.equal(response.statusCode,404,opts.url);
  }
  const start=await dispatch('admin/staff-oidc/start',{url:STAFF_LOGIN_PATH+'?next=/admin'});
  assert.equal(start.statusCode,404);
  const bad=await dispatch('admin/students/%ZZ');assert.equal(bad.statusCode,404);
});
test('M-133 real consolidated handler synthetic signed OIDC start/callback/logout round trip with no legacy redirect',async()=>{
  await isolatedEnv(env,async()=>{
    let attempt=null,issued=null,revoked=false,tokenExchanges=0;
    const json=v=>new Response(JSON.stringify(v),{status:200,headers:{'content-type':'application/json'}});
    globalThis.fetch=async(url,opts)=>{
      const path=new URL(url);
      if(path.href===issuer+'/oauth/token'){
        tokenExchanges++;
        const form=new URLSearchParams(opts.body);assert.equal(form.get('code_verifier'),attempt.codeVerifier);
        const now=Math.floor(Date.now()/1000);
        const parts=[{typ:'JWT',alg:'RS256',kid:'m133-key'},{iss:issuer,sub:'synthetic-m133',
          aud:env.JG_STAFF_OIDC_CLIENT_ID,nonce:attempt.nonce,iat:now-5,exp:now+300}]
          .map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
        const signed=parts+'.'+crypto.sign('RSA-SHA256',Buffer.from(parts),privateKey).toString('base64url');
        return json({token_type:'Bearer',access_token:'m133-fixture-token',id_token:signed});
      }
      assert.equal(path.origin,env.SUPABASE_URL);const a=JSON.parse(opts.body);
      switch(path.pathname){
        case '/rest/v1/rpc/consume_api_rate_limit':return json({allowed:true});
        case '/rest/v1/rpc/m138_create_oidc_attempt':attempt=a.p_record;return json(true);
        case '/rest/v1/rpc/m138_consume_oidc_attempt':{
          const match=attempt&&!attempt.consumed&&a.p_state_digest===attempt.stateDigest&&a.p_binding_digest===attempt.bindingDigest;
          if(!match)return json(null);const row={...attempt};attempt.consumed=true;return json(row);
        }
        case '/rest/v1/rpc/m138_lookup_staff':
          return json({id:actor,provider_subject:a.p_provider_subject,role:'academic_admin',active:true});
        case '/rest/v1/rpc/m138_issue_staff_session':issued=a.p_session_digest;assert.equal(a.p_staff_id,actor);return json(true);
        case '/rest/v1/rpc/m138_resolve_staff_session':
          return json(a.p_session_digest===issued&&!revoked?{staffId:actor,role:'academic_admin'}:null);
        case '/rest/v1/rpc/m138_revoke_staff_session':
          assert.equal(a.p_session_digest,issued);revoked=true;return json(true);
        default:throw Error('unexpected synthetic request '+path.pathname);
      }
    };
    const start=await dispatch('admin/staff-oidc/start');
    assert.equal(start.statusCode,302,JSON.stringify(start.body));
    const loc=new URL(start.getHeader('Location'));
    assert.equal(loc.origin,new URL(issuer).origin);assert.equal(loc.searchParams.get('code_challenge_method'),'S256');
    const binding=start.getHeader('Set-Cookie').split(';')[0];
    const callbackRoute='admin/staff-oidc/callback';
    const callbackUrl='/api/'+callbackRoute+'?state='+loc.searchParams.get('state')+'&code=synthetic-code&iss='+encodeURIComponent(issuer);
    const cb=await dispatch(callbackRoute,{url:callbackUrl,cookie:binding,headers:{'sec-fetch-site':'cross-site'}});
    assert.equal(cb.statusCode,303,JSON.stringify(cb.body));
    assert.equal(cb.getHeader('Location'),origin+'/staff-preview/students');
    const bearer=cb.getHeader('Set-Cookie')[1].split(';')[0];
    assert.match(cb.getHeader('Set-Cookie')[1],/HttpOnly; Secure; SameSite=Strict/);
    assert.equal(staffSessionDigestFromRequest({headers:{cookie:bearer}}),issued);
    const boot=await dispatch('admin/staff-oidc/logout-bootstrap',{cookie:bearer,headers:{'x-jg-staff-auth':'preview'}});
    assert.equal(boot.statusCode,200,JSON.stringify(boot.body));
    assert.deepEqual(Object.keys(boot.body).sort(),['csrfToken','success']);
    assert.notEqual(boot.body.csrfToken,makeStaffSessionCsrfToken({headers:{cookie:bearer}},{secret}));
    const logged=await dispatch('admin/staff-oidc/logout',{method:'POST',cookie:bearer,headers:{origin,'x-jg-staff-csrf':boot.body.csrfToken}});
    assert.equal(logged.statusCode,200,JSON.stringify(logged.body));assert.equal(revoked,true);
    assert.match(logged.getHeader('Set-Cookie'),/Max-Age=0/);
    const after=await dispatch('admin/staff-oidc/logout-bootstrap',{cookie:bearer,headers:{'x-jg-staff-auth':'preview'}});
    assert.equal(after.statusCode,401);
    const replay=await dispatch(callbackRoute,{url:callbackUrl,cookie:binding,headers:{'sec-fetch-site':'cross-site'}});
    assert.equal(replay.statusCode,401);assert.equal(tokenExchanges,1);
  });
});
test('M-133 logout bootstrap authenticates active session without global grants and strictly denies cross-site, no cookie, role/store failure',async()=>{
  const url='/api/admin/staff-oidc/logout-bootstrap';
  let resolves=0;
  const store={async resolve(digest){resolves++;return {staffId:actor,role:'academic_auditor'};}};
  const run=async(headers={},extra={},deps={})=>{
    const r=response();await bootstrapPreviewStaffLogout({method:'GET',url,query:{},headers:{host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app',
      'sec-fetch-site':'same-origin','x-jg-staff-auth':'preview',cookie,...headers},...extra},r,
      {env,rest:async()=>{throw Error('unexpected DB');},limiter:async()=>true,sessionStore:store,...deps});return r;
  };
  const good=await run();assert.equal(good.statusCode,200);
  assert.equal(good.body.csrfToken,makeStaffLogoutCsrfToken({headers:{cookie}},{secret}));
  for(const headers of [{'sec-fetch-site':'cross-site'},{host:'evil.example'}, {'x-jg-staff-auth':'wrong'},{'sec-fetch-mode':'navigate'}])
    assert.equal((await run(headers)).statusCode,403);
  assert.equal(resolves,1);
  assert.equal((await run({cookie:''})).statusCode,401);
  assert.equal((await run({}, {},{sessionStore:{resolve:async()=>null}})).statusCode,401);
  assert.equal((await run({}, {},{sessionStore:{resolve:async()=>{throw Error('down');}}})).statusCode,503);
  assert.equal((await run({}, {},{limiter:async()=>false})).statusCode,503);
  const out=response();await logoutPreviewStaffOidc({method:'POST',url:'/api/admin/staff-oidc/logout',
    headers:{host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app','sec-fetch-site':'same-origin',cookie,
      'x-jg-staff-csrf':makeStaffSessionCsrfToken({headers:{cookie}},{secret})}},out,
    {env,limiter:async()=>true,sessionStore:{revoke:async()=>{throw Error('must not revoke');}}});
  assert.equal(out.statusCode,403);
});
test('M-133 browser logout uses only fresh logout proof and never retries denied/ambiguous request',async()=>{
  assert.equal(staffOidcUiEnabled({}),false);
  assert.equal(staffOidcUiEnabled(uiEnv),true);
  for(const [mode,expectedCalls] of [['off',0],['bad',1],['denied',2],['success',2]]){
    const calls=[];
    const fetchImpl=async(path,options)=>{
      calls.push({path,options});
      if(path.endsWith('logout-bootstrap'))return {ok:true,json:async()=>({success:true,csrfToken:mode==='bad'?'x':'A'.repeat(43)})};
      assert.equal(options.method,'POST');assert.equal(options.headers['X-JG-Staff-CSRF'],'A'.repeat(43));
      return {ok:mode==='success',status:503,json:async()=>({success:true,authenticated:false})};
    };
    if(mode==='success')assert.equal(await logoutStaffPreview({env:uiEnv,fetchImpl}),true);
    else await assert.rejects(()=>logoutStaffPreview({env:mode==='off'?{}:uiEnv,fetchImpl}));
    assert.equal(calls.length,expectedCalls);
    for(const c of calls){assert.equal(c.options.credentials,'same-origin');assert.equal(c.options.redirect,'error');}
  }
});
test('M-133 keeps hosted release gates closed and UI auth independent of shared admin',()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
  const router=read('../server/api/router.js'),ui=read('../src/features/admin/students/StaffStudentPreviewPage.jsx');
  assert.ok(router.includes('exactStaffRoute'));
  assert.ok(ui.includes('STAFF_LOGIN_PATH'));
  assert.ok(ui.includes('setSuspended(true)'));
  assert.doesNotMatch(ui,/requireAdminSession|useAdminSession/);
  const m=JSON.parse(read('./fixtures/m132-staging-readiness-review.json'));
  assert.equal(m.stagingReady,false);assert.equal(m.productionReady,false);
  assert.equal(m.blockers.filter(x=>x.state==='source_remediated_hosted_pending').length,5);
  assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
  assert.equal(JSON.parse(read('./fixtures/m090-archive-security-release-gates.json')).productionReady,false);
});
