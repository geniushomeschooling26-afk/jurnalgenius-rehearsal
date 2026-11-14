// M-117: real OIDC PKCE signed-ID-token HTTP path, Preview gated, synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  startPreviewStaffOidc,callbackPreviewStaffOidc,logoutPreviewStaffOidc,
} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {STAFF_OIDC_ATTEMPT_COOKIE} from '../server/api/_lib/staffOidcAuthorizationFlow.js';
import {STAFF_SESSION_COOKIE,makeStaffLogoutCsrfToken}
  from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const now=Date.parse('2026-11-08T03:00:00.000Z');
const origin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';
const issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1';
const actor='47000000-0000-4000-8000-000000000001';
const subject='staff-m117';
const provider='oidc:'+crypto.createHash('sha256')
  .update(issuer+'\0'+subject).digest('hex');
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk=publicKey.export({format:'jwk'});
const env={
  VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'z'.repeat(40),
  JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:origin,
  JG_STAFF_OIDC_ISSUER:issuer,
  JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize',
  JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',
  JG_STAFF_OIDC_CLIENT_ID:'jurnalgenius-staff-m117',
  JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[
    {kty:'RSA',kid:'m117-key',alg:'RS256',n:jwk.n,e:jwk.e}
  ]}),
  JG_STAFF_MASTER_CSRF_SECRET:'C'.repeat(48),
};
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,ended:false,headersSent:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.body=v;this.headersSent=true;return this;},
    end(){this.ended=true;this.headersSent=true;return this;},
  };
}
function request(route,extras={}){
  return {method:'GET',url:route,headers:{
    host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app',
    'sec-fetch-site':'same-origin',...extras,
  }};
}
function attempts(){
  const rows=new Map();
  return {
    rows,
    async createIfAbsent(record){
      if(rows.has(record.stateDigest))return false;
      rows.set(record.stateDigest,record);return true;
    },
    async consumeOnce({stateDigest,bindingDigest}){
      const value=rows.get(stateDigest);
      if(!value||value.bindingDigest!==bindingDigest)return null;
      rows.delete(stateDigest);return value;
    },
  };
}
function sessions(calls){
  const data=new Map();
  return {
    data,
    async issue(digest,id){
      calls.sessionIssueCalls++;
      if(id!==actor||data.has(digest))return false;
      data.set(digest,{id,revoked:false});return true;
    },
    async resolve(digest){
      const row=data.get(digest);
      if(!row||row.revoked)return null;
      return {staffId:row.id,role:'academic_admin'};
    },
    async revoke(digest){
      const row=data.get(digest);
      if(!row||row.revoked)return false;
      row.revoked=true;return true;
    },
  };
}
function idToken(nonce){
  const payload=[
    {typ:'JWT',alg:'RS256',kid:'m117-key'},
    {iss:issuer,sub:subject,aud:env.JG_STAFF_OIDC_CLIENT_ID,nonce,
      iat:Math.floor(now/1000)-20,exp:Math.floor(now/1000)+300},
  ].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
  return payload+'.'+crypto.sign('RSA-SHA256',Buffer.from(payload),privateKey)
    .toString('base64url');
}
function tokenFetch(nonce,calls){
  return async(url,options)=>{
    calls.token++;
    assert.equal(url,env.JG_STAFF_OIDC_TOKEN_ENDPOINT);
    assert.equal(options.method,'POST');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    const form=new URLSearchParams(options.body);
    assert.equal(form.get('code_verifier')?.length,43);
    assert.equal(form.get('grant_type'),'authorization_code');
    return new Response(JSON.stringify({
      token_type:'Bearer',access_token:'m117-access-never-browser',
      id_token:idToken(nonce),
    }),{status:200,headers:{'content-type':'application/json'}});
  };
}
function dependencies({settings={},badRate=false,failDB=false,
  directoryId=actor}={}){
  const calls={token:0,directory:0,rate:0,
    directorySubjectMatched:false,directoryReplyReturned:false,
    sessionIssueCalls:0,stages:[]};
  const testStageObserver=label=>calls.stages.push(label);
  const attemptStore=attempts(),sessionStore=sessions(calls);
  const limiter=async(r,res)=>{
    calls.rate++;
    if(badRate)res.setHeader('X-RateLimit-Degraded','1');
    return true;
  };
  const rest=async(path,opts)=>{
    assert.equal(path,'rpc/m138_lookup_staff');
    calls.directory++;
    const parsed=JSON.parse(opts.body);
    calls.directorySubjectMatched=parsed?.p_provider_subject===provider;
    assert.deepEqual(parsed,{p_provider_subject:provider});
    if(failDB)return {status:503,ok:false,json:async()=>null};
    calls.directoryReplyReturned=true;
    return {status:200,ok:true,json:async()=>({
      id:directoryId,provider_subject:provider,role:'academic_admin',active:true,
    })};
  };
  return {env:{...env,...settings},attemptStore,sessionStore,rest,limiter,
    testStageObserver,calls};
}
async function begun(deps){
  const res=response();
  await startPreviewStaffOidc(
    request('/api/admin/staff-oidc/start'),res,{...deps,nowMs:now});
  return res;
}
function callbackRequest(location,cookie,override={}){
  const uri=new URL(location);
  const binding=cookie.split(';')[0];
  const query='/api/admin/staff-oidc/callback?state='+
    encodeURIComponent(uri.searchParams.get('state'))+
    '&code='+encodeURIComponent('m117+opaque/auth-code')+
    '&iss='+encodeURIComponent(issuer);
  return request(query,{
    'sec-fetch-site':'cross-site',cookie:binding,...override,
  });
}

test('M-117 OIDC HTTP disabled in Production/misconfigured; no provider, DB, cookies',async()=>{
  for(const config of [
    {JG_STAFF_OIDC_MODE:''},{JG_STAFF_OIDC_MODE:'typo'},
    {VERCEL_ENV:'production'},
    {SUPABASE_URL:'https://school.example'},
    {JG_STAFF_OIDC_PINNED_JWKS_JSON:'{}'},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://evil.example/path'},
    {JG_STAFF_OIDC_TOKEN_ENDPOINT:'https://evil.example/token'},
  ]){
    const deps=dependencies({settings:config});
    const s=await begun(deps);
    assert.equal(s.statusCode,503,JSON.stringify(config));
    assert.equal(deps.attemptStore.rows.size,0);
    assert.equal(s.getHeader('Set-Cookie'),undefined);
    const c=response();
    await callbackPreviewStaffOidc(
      callbackRequest('https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/authorize?state='+
        'x'.repeat(43),'jg_staff_oidc_attempt='+ 'y'.repeat(43)),
      c,{...deps,nowMs:now,fetchImpl:async()=>{throw Error('network');}});
    assert.equal(c.statusCode,503);
    assert.equal(deps.calls.directory,0);
    assert.equal(deps.calls.token,0);
  }
});

test('M-117 HTTP start uses pinned IdP PKCE S256 and HttpOnly Lax binding',async()=>{
  const deps=dependencies(),s=await begun(deps);
  assert.equal(s.statusCode,302,JSON.stringify(s.body));
  assert.equal(s.ended,true);
  const url=new URL(s.getHeader('Location'));
  assert.equal(url.origin,new URL(issuer).origin);
  assert.equal(url.searchParams.get('response_type'),'code');
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(url.searchParams.get('redirect_uri'),
    origin+'/api/admin/staff-oidc/callback');
  const cookie=s.getHeader('Set-Cookie');
  assert.match(cookie,/^jg_staff_oidc_attempt=[A-Za-z0-9_-]{43};/);
  for(const expected of ['HttpOnly','Secure','SameSite=Lax','Max-Age=300'])
    assert.ok(cookie.includes(expected));
  assert.equal(deps.attemptStore.rows.size,1);
  assert.equal(deps.calls.rate,1);
  assert.equal(url.searchParams.has('code_verifier'),false);
  assert.equal(s.getHeader('Referrer-Policy'),'no-referrer');
});

test('M-117 callback exchanges signed ID token once, issues real opaque session and clears attempt',async()=>{
  assert.equal(provider,'oidc:'+crypto.createHash('sha256')
    .update(issuer+'\u0000'+subject).digest('hex'),
    'M-117 test provider subject must contain a real NUL separator');
  const deps=dependencies(),start=await begun(deps);
  const nonce=new URL(start.getHeader('Location')).searchParams.get('nonce');
  const res=response();
  const requestObj=callbackRequest(start.getHeader('Location'),
    start.getHeader('Set-Cookie'));
  await callbackPreviewStaffOidc(requestObj,res,{
    ...deps,nowMs:now+1000,fetchImpl:tokenFetch(nonce,deps.calls),
  });
  // Never expose OIDC tokens in diagnostics: report only stage counters.
  const stage={
    tokenExchangeCalls:deps.calls.token,
    directoryLookupCalls:deps.calls.directory,
    directorySubjectMatched:deps.calls.directorySubjectMatched,
    directoryReplyReturned:deps.calls.directoryReplyReturned,
    sessionIssueCalls:deps.calls.sessionIssueCalls,
    stages:deps.calls.stages,
    remainingAttempts:deps.attemptStore.rows.size,
    issuedSessionCount:deps.sessionStore.data.size,
  };
  assert.equal(res.statusCode,303,JSON.stringify({error:res.body?.error?.code,stage}));
  assert.equal(res.getHeader('Location'),origin+'/staff-preview/students');
  assert.equal(res.ended,true);
  const cookies=res.getHeader('Set-Cookie');
  assert.equal(Array.isArray(cookies),true);
  assert.match(cookies[0],/jg_staff_oidc_attempt=;.*Max-Age=0/);
  assert.match(cookies[1],/^__Host-jg_staff_session=[A-Za-z0-9_-]{43};/);
  assert.ok(cookies[1].includes('HttpOnly; Secure; SameSite=Strict'));
  assert.equal(cookies[1].includes('Domain='),false);
  assert.equal(deps.sessionStore.data.size,1);
  assert.equal(deps.attemptStore.rows.size,0);
  assert.equal(deps.calls.token,1);
  assert.equal(deps.calls.directory,1);
  const joined=JSON.stringify(cookies);
  for(const secret of ['m117-access-never-browser','m117+opaque/auth-code'])
    assert.ok(!joined.includes(secret));
  const replay=response();
  await callbackPreviewStaffOidc(requestObj,replay,{
    ...deps,nowMs:now+1100,fetchImpl:tokenFetch(nonce,deps.calls),
  });
  assert.equal(replay.statusCode,401);
  assert.equal(deps.sessionStore.data.size,1);
  assert.equal(deps.calls.token,1);
});

test('M-117 callback rejects missing binding, swapped state and duplicate cookie without token exchange',async()=>{
  const deps=dependencies(),start=await begun(deps);
  const url=new URL(start.getHeader('Location'));
  const cookie=start.getHeader('Set-Cookie');
  const cases=[
    callbackRequest(start.getHeader('Location'),cookie,{cookie:''}),
    callbackRequest(start.getHeader('Location'),cookie,{
      cookie:cookie.split(';')[0]+'; '+cookie.split(';')[0],
    }),
    callbackRequest(start.getHeader('Location'),cookie,{host:'evil.example'}),
    callbackRequest(start.getHeader('Location'),cookie).url.replace(
      url.searchParams.get('state'),'z'.repeat(43)),
  ];
  for(const item of cases){
    const r=response();
    await callbackPreviewStaffOidc(typeof item==='string'
      ?{...callbackRequest(start.getHeader('Location'),cookie),url:item}:item,r,{
      ...deps,nowMs:now+1000,
      fetchImpl:async()=>{throw Error('should not exchange');},
    });
    assert.ok([401,403].includes(r.statusCode),JSON.stringify(r.body));
    assert.equal(r.getHeader('Set-Cookie'),
      'jg_staff_oidc_attempt=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  }
  assert.equal(deps.sessionStore.data.size,0);
  assert.equal(deps.calls.directory,0);
});

test('M-117 logout requires CSRF and origin; revoked session cleared, DB failure not success',async()=>{
  const deps=dependencies(),start=await begun(deps);
  const nonce=new URL(start.getHeader('Location')).searchParams.get('nonce');
  const logged=response();
  await callbackPreviewStaffOidc(callbackRequest(start.getHeader('Location'),
    start.getHeader('Set-Cookie')),logged,{
      ...deps,nowMs:now+1000,fetchImpl:tokenFetch(nonce,deps.calls),
    });
  assert.equal(logged.statusCode,303,JSON.stringify({
    error:logged.body?.error?.code,
    tokenExchangeCalls:deps.calls.token,
    directoryLookupCalls:deps.calls.directory,
    directorySubjectMatched:deps.calls.directorySubjectMatched,
    directoryReplyReturned:deps.calls.directoryReplyReturned,
    sessionIssueCalls:deps.calls.sessionIssueCalls,
    stages:deps.calls.stages,
    issuedSessionCount:deps.sessionStore.data.size,
  }));
  const bearer=logged.getHeader('Set-Cookie')[1].split(';')[0];
  const req=request('/api/admin/staff-oidc/logout',{
    cookie:bearer,origin,'x-jg-staff-csrf':'invalid',
  });
  req.method='POST';
  let r=response();
  await logoutPreviewStaffOidc(req,r,deps);
  assert.equal(r.statusCode,403);
  assert.equal([...deps.sessionStore.data.values()][0].revoked,false);
  req.headers['x-jg-staff-csrf']=makeStaffLogoutCsrfToken(req,{
    secret:env.JG_STAFF_MASTER_CSRF_SECRET,
  });
  r=response();await logoutPreviewStaffOidc(req,r,deps);
  assert.equal(r.statusCode,200,JSON.stringify(r.body));
  assert.equal(r.body.authenticated,false);
  assert.equal([...deps.sessionStore.data.values()][0].revoked,true);
  assert.match(r.getHeader('Set-Cookie'),/Max-Age=0/);
  const out=response();
  const broken={...deps,sessionStore:{
    async revoke(){throw Error('private-store-unavailable');},
  }};
  await logoutPreviewStaffOidc(req,out,broken);
  assert.equal(out.statusCode,503);
  assert.match(out.getHeader('Set-Cookie'),/Max-Age=0/);
});

test('M-117 degraded rate, wrong start origin and invalid provider cannot authenticate',async()=>{
  const deps=dependencies({badRate:true});
  const r=await begun(deps);
  assert.equal(r.statusCode,503);
  assert.equal(deps.attemptStore.rows.size,0);
  const other=dependencies();
  const s=response();
  await startPreviewStaffOidc(request('/api/admin/staff-oidc/start',{
    'sec-fetch-site':'cross-site',
  }),s,{...other,nowMs:now});
  assert.equal(s.statusCode,403);
  assert.equal(other.attemptStore.rows.size,0);
  const signed=await begun(other);
  const callback=response();
  const nonce=new URL(signed.getHeader('Location')).searchParams.get('nonce');
  const wrongFetch=async()=>new Response(JSON.stringify({
    token_type:'Bearer',access_token:'unused',
    id_token:idToken('WRONG_NONCE_'+nonce),
  }),{status:200,headers:{'content-type':'application/json'}});
  await callbackPreviewStaffOidc(callbackRequest(
    signed.getHeader('Location'),signed.getHeader('Set-Cookie')),
    callback,{...other,nowMs:now+1000,fetchImpl:wrongFetch});
  assert.equal(callback.statusCode,401);
  assert.equal(other.sessionStore.data.size,0);
});

test('M-117 directory UUID accepts canonical 5 groups; malformed 4-group IDs never issue sessions',async()=>{
  // This guards against a shortened UUID regexp in the HTTP directory adapter.
  const server=read('../server/api/_lib/staffOidcPreviewRoutes.js');
  assert.ok(server.includes('const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;'));
  const canonical=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  assert.equal(canonical.test(actor),true);
  assert.equal(canonical.test('47000000-0000-4000-000000000001'),false);
  assert.equal(canonical.test(actor+'-extra'),false);
  assert.equal(canonical.test('not-a-uuid'),false);
  const invalid='47000000-0000-4000-000000000001';
  const deps=dependencies({directoryId:invalid});
  const start=await begun(deps);
  const nonce=new URL(start.getHeader('Location')).searchParams.get('nonce');
  const res=response();
  await callbackPreviewStaffOidc(callbackRequest(start.getHeader('Location'),
    start.getHeader('Set-Cookie')),res,{
      ...deps,nowMs:now+1000,fetchImpl:tokenFetch(nonce,deps.calls),
    });
  assert.equal(res.statusCode,401);
  assert.deepEqual(deps.calls.stages,['directory-invalid']);
  assert.equal(deps.calls.directorySubjectMatched,true);
  assert.equal(deps.calls.sessionIssueCalls,0);
  assert.equal(deps.sessionStore.data.size,0);
});

test('M-117 routes are new, Preview gated and all 10+14 production gates stay false',()=>{
  const code=read('../server/api/_lib/staffOidcPreviewRoutes.js');
  for(const [file,fn]of [
    ['start.js','startPreviewStaffOidc'],
    ['callback.js','callbackPreviewStaffOidc'],
    ['logout.js','logoutPreviewStaffOidc'],
  ]){
    const route=read('../server/api/admin/staff-oidc/'+file);
    assert.ok(route.includes(fn));
  }
  for(const expected of [
    "env?.JG_STAFF_OIDC_MODE!=='preview'",
    "env.VERCEL_ENV!=='preview'",
    "env.SUPABASE_URL!==PREVIEW_SUPABASE",
    "rpc/m138_lookup_staff",
    "consumeStaffOidcCallback","exchangeAndResolveStaffOidc",
    "issueVerifiedStaffSession","revokeStaffSession",
  ])assert.ok(code.includes(expected),expected);
  assert.doesNotMatch(code,/requireAdminSession|ADMIN_SESSION_COOKIE/);
  assert.doesNotMatch(code,/console\.log|process\.stdout/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(read('../docs/counselor-reports/m117-staff-oidc-preview-routes.md')
    .includes('Production tetap BLOCKED'));
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m117-staff-oidc-preview-routes.test.mjs'));
});
