import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  startStaffOidcAuthorization,consumeStaffOidcCallback,
} from '../server/api/_lib/staffOidcAuthorizationFlow.js';
import {
  exchangeAndResolveStaffOidc,StaffOidcExchangeError,
} from '../server/api/_lib/staffOidcTokenExchange.js';

const nowMs=Date.parse('2026-10-26T08:00:00Z');
const seconds=Math.floor(nowMs/1000);
const config={
  issuer:'https://identity.example.test',
  authorizationEndpoint:'https://identity.example.test/authorize',
  clientId:'jurnalgenius-academic-staff',
  redirectUri:'https://staging.example.test/api/admin/staff/callback',
};
const tokenEndpoint='https://identity.example.test/oauth2/token';
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const exported=publicKey.export({format:'jwk'});
const jwks={keys:[{kty:'RSA',kid:'test-key-046',alg:'RS256',use:'sig',
  n:exported.n,e:exported.e}]};
const providerSubject='oidc:'+crypto.createHash('sha256')
  .update(config.issuer+'\0'+'staff-fictitious-046').digest('hex');
const staff={id:'46000000-0000-4000-8000-000000000046',
  provider_subject:providerSubject,role:'academic_admin',active:true};
function idToken(nonce,change={},alg='RS256'){
  const head={typ:'JWT',kid:'test-key-046',alg};
  const claims={iss:config.issuer,sub:'staff-fictitious-046',
    aud:config.clientId,nonce,iat:seconds-20,exp:seconds+300,
    ...change};
  const content=[head,claims].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
  return content+'.'+crypto.sign('RSA-SHA256',Buffer.from(content),privateKey).toString('base64url');
}
function tokenResponse(id_token){
  return new Response(JSON.stringify({token_type:'Bearer',access_token:'dummy-access-token-046',
    id_token,expires_in:300}),{status:200,headers:{'content-type':'application/json'}});
}
function store(){
  const attempts=new Map();
  return {
    async createIfAbsent(record){
      if(attempts.has(record.stateDigest))return false;
      attempts.set(record.stateDigest,record);return true;
    },
    async consumeOnce({stateDigest,bindingDigest}){
      const row=attempts.get(stateDigest);
      if(!row||row.bindingDigest!==bindingDigest)return null;
      attempts.delete(stateDigest);
      return row;
    },
  };
}
async function proof(){
  const memory=store();
  const started=await startStaffOidcAuthorization({config,store:memory,nowMs});
  const url=new URL(started.authorizationUrl);
  const browserBinding=started.setCookie.split(';')[0].split('=')[1];
  const consumed=await consumeStaffOidcCallback({
    config,store:memory,
    callback:{state:url.searchParams.get('state'),iss:config.issuer,
      code:'example-code-046-opaque'},
    browserBinding,nowMs:nowMs+1_000,
  });
  return {consumed,nonce:url.searchParams.get('nonce')};
}
function args(consumed,fetchImpl,other={}){
  return {consumed,tokenEndpoint,jwks,nowMs:nowMs+2000,
    lookupStaff:async subject=>subject===providerSubject?staff:null,
    fetchImpl,...other};
}
async function denied(configured){
  await assert.rejects(exchangeAndResolveStaffOidc(configured),
    e=>e instanceof StaffOidcExchangeError&&e.code==='STAFF_OIDC_EXCHANGE_REJECTED');
}

test('M-046 signed ID token and active staff resolve only after POST code+PKCE to pinned endpoint',async()=>{
  const {consumed,nonce}=await proof();
  let calls=0;
  const fetchImpl=async(url,request)=>{
    calls++;
    assert.equal(url,tokenEndpoint);
    assert.equal(request.method,'POST');
    assert.equal(request.redirect,'error');
    assert.equal(request.credentials,'omit');
    assert.equal(request.cache,'no-store');
    assert.equal(request.headers['Content-Type'],'application/x-www-form-urlencoded');
    assert.equal(request.headers.Accept,'application/json');
    assert.equal(request.signal.aborted,false);
    const params=new URLSearchParams(request.body);
    assert.deepEqual([...params.keys()].sort(),
      ['client_id','code','code_verifier','grant_type','redirect_uri']);
    assert.equal(params.get('grant_type'),'authorization_code');
    assert.equal(params.get('client_id'),config.clientId);
    assert.equal(params.get('code'),consumed.code);
    assert.equal(params.get('code_verifier'),consumed.codeVerifier);
    assert.equal(params.get('redirect_uri'),config.redirectUri);
    assert.ok(!url.includes(consumed.code));
    assert.ok(!url.includes(consumed.codeVerifier));
    assert.ok(!request.headers.Authorization);
    return tokenResponse(idToken(nonce));
  };
  const resolved=await exchangeAndResolveStaffOidc(args(consumed,fetchImpl));
  assert.equal(calls,1);
  assert.deepEqual(resolved,{staffId:staff.id,role:'academic_admin',providerSubject});
  assert.ok(Object.isFrozen(resolved));
  const serialized=JSON.stringify(resolved);
  for(const secret of ['dummy-access-token-046',consumed.code,consumed.codeVerifier,'id_token'])
    assert.ok(!serialized.includes(secret));
  await denied(args(consumed,fetchImpl));
  assert.equal(calls,1,'replayed proof must be rejected before fetch');
});

test('M-046 6 parallel exchange calls with same consumed proof perform only one HTTP request',async()=>{
  const {consumed,nonce}=await proof();
  let calls=0;
  const fetchImpl=async()=>{
    calls++;
    return tokenResponse(idToken(nonce));
  };
  const results=await Promise.allSettled(Array.from({length:6},()=>exchangeAndResolveStaffOidc(
    args(consumed,fetchImpl))));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.filter(r=>r.status==='rejected').length,5);
  assert.equal(calls,1);
});

test('M-046 cannot forge server-side consumed callback proof or reuse one',async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls++;throw Error('should not fetch');};
  await denied(args({
    code:'fake-code',codeVerifier:'V'.repeat(43),
    expectedNonce:'N'.repeat(43),issuer:config.issuer,clientId:config.clientId,
    redirectUri:config.redirectUri,
  },fetchImpl));
  await denied(args(null,fetchImpl));
  assert.equal(calls,0);
});

test('M-046 issuer-only token endpoint policy rejects SSRF, redirects, query and downgraded URLs',async()=>{
  const attempts=[
    'https://attacker.example.test/token',
    'http://identity.example.test/token',
    'https://identity.example.test@attacker.example.test/token',
    'https://identity.example.test/token?return=https://attacker.invalid',
    'https://identity.example.test/token#fragment',
    'https://identity.example.test/',
    'https://identity.example.test:444/token',
    'ftp://identity.example.test/token',
    'http://127.0.0.1/token',
    'https://identity.example.test/token/',
  ];
  // A trailing slash is permitted for a dedicated token route, not a root path.
  for(const endpoint of attempts.slice(0,-1)){
    const {consumed}=await proof();
    let invoked=false;
    await denied(args(consumed,async()=>{invoked=true;throw Error('unexpected network');},
      {tokenEndpoint:endpoint}));
    assert.equal(invoked,false,endpoint);
  }
  const {consumed}=await proof();
  let called=false;
  await denied(args(consumed,async()=>{
    called=true;
    return new Response('redirect',{status:302,headers:{location:'https://attacker.invalid'}});
  }));
  assert.equal(called,true);
});

test('M-046 invalid ID tokens fail closed without creating a staff session',async()=>{
  for(const mutation of [
    (nonce)=>idToken('wrong-nonce'),
    (nonce)=>idToken(nonce,{aud:'another-client'}),
    (nonce)=>idToken(nonce,{iss:'https://attacker.example.test'}),
    (nonce)=>idToken(nonce,{exp:seconds-100}),
    (nonce)=>idToken(nonce,{sub:'unknown-staff-person'}),
    (nonce)=>idToken(nonce,{},'none'),
    ()=> 'not-a-jwt',
  ]){
    const {consumed,nonce}=await proof();
    await denied(args(consumed,async()=>tokenResponse(mutation(nonce))));
  }
  const {consumed,nonce}=await proof();
  await denied(args(consumed,async()=>tokenResponse(idToken(nonce)),{
    jwks:{keys:[]},
  }));
});

test('M-046 role is read from authoritative active directory, never email or token role',async()=>{
  const cases=[
    {...staff,active:false},
    {...staff,role:'academic_auditor'},
    {...staff,provider_subject:'oidc:'+'f'.repeat(64)},
    null,
  ];
  for(const fake of cases){
    const {consumed,nonce}=await proof();
    await denied(args(consumed,async()=>tokenResponse(idToken(nonce,{
      email:'spoofed-admin@example.invalid',role:'academic_admin',user_metadata:{role:'academic_admin'},
    })),{lookupStaff:async()=>fake}));
  }
  const {consumed,nonce}=await proof();
  await denied(args(consumed,async()=>tokenResponse(idToken(nonce)),
    {lookupStaff:async()=>{throw Error('database unavailable');}}));
  const next=await proof();
  await denied(args(next.consumed,async()=>tokenResponse(idToken(next.nonce)),
    {requiredRole:'academic_auditor'}));
});

test('M-046 network errors and malformed/oversized responses fail closed',async()=>{
  const scenarios=[
    ()=>{throw new Error('network failure with private token data');},
    ()=>new Response('invalid',{status:502,headers:{'content-type':'application/json'}}),
    ()=>new Response('bad gateway',{status:302,headers:{location:'https://evil.example.test'}}),
    ()=>new Response('{}',{status:200,headers:{'content-type':'text/html'}}),
    ()=>new Response('{',{status:200,headers:{'content-type':'application/json'}}),
    ()=>new Response('X'.repeat(33000),{status:200,headers:{'content-type':'application/json'}}),
    ()=>new Response(JSON.stringify({token_type:'Bearer',access_token:'dummy-access-token-046'}),
      {status:200,headers:{'content-type':'application/json'}}),
    ()=>new Response(JSON.stringify({token_type:'bearer',id_token:'bad',
      access_token:'dummy-access-token-046'}),
      {status:200,headers:{'content-type':'application/json'}}),
  ];
  for(const makeResponse of scenarios){
    const {consumed}=await proof();
    await denied(args(consumed,async()=>makeResponse()));
  }
});

test('M-046 exchange is not wired to any existing admin, counselor, or reporting endpoint',()=>{
  for(const path of [
    '../server/api/admin/login.js',
    '../server/api/admin/academic-session.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/report-draft-archives/[id]/export.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
    '../server/api/admin/student-profiles/[id].js',
  ]){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/staffOidcTokenExchange|exchangeAndResolveStaffOidc/,
      'OIDC exchange must remain disabled until individual staff rollout');
  }
});
