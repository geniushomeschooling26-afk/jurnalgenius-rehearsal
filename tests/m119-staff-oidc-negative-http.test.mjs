// M-119 — Negative controls for the real dormant M-117 HTTP callback path.
// Synthetic IdP, signed test JWTs and in-memory stores only. No school data.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  startPreviewStaffOidc,callbackPreviewStaffOidc,
} from '../server/api/_lib/staffOidcPreviewRoutes.js';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const now=Date.parse('2026-11-08T03:00:00Z');
const origin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';
const issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1';
const staffId='47000000-0000-4000-8000-000000000001';
const subject='staff-m119';
const clientId='jurnalgenius-staff-m119';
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
  JG_STAFF_OIDC_CLIENT_ID:clientId,
  JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[
    {kty:'RSA',kid:'m119-key',alg:'RS256',n:jwk.n,e:jwk.e},
  ]}),
  JG_STAFF_MASTER_CSRF_SECRET:'C'.repeat(48),
};
function response(){
  const headers=new Map();
  return {
    statusCode:200,body:null,ended:false,headersSent:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(body){this.body=body;this.headersSent=true;return this;},
    end(){this.ended=true;this.headersSent=true;return this;},
  };
}
function request(route,extra={}){
  return {method:'GET',url:route,headers:{
    host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app','sec-fetch-site':'cross-site',...extra,
  }};
}
function dependencies({role='academic_admin',active=true,
  directorySubject=provider}={}){
  const calls={token:0,directory:0,issue:0};
  const attempts=new Map(),sessions=new Map();
  const attemptStore={
    async createIfAbsent(record){
      if(attempts.has(record.stateDigest))return false;
      attempts.set(record.stateDigest,record);return true;
    },
    async consumeOnce({stateDigest,bindingDigest}){
      const row=attempts.get(stateDigest);
      if(!row||row.bindingDigest!==bindingDigest)return null;
      attempts.delete(stateDigest);return row;
    },
  };
  const sessionStore={
    async issue(digest,id){
      calls.issue++;
      if(id!==staffId||sessions.has(digest))return false;
      sessions.set(digest,{id});return true;
    },
  };
  const rest=async(path,opts)=>{
    assert.equal(path,'rpc/m138_lookup_staff');
    assert.deepEqual(JSON.parse(opts.body),{p_provider_subject:provider});
    calls.directory++;
    return {status:200,ok:true,json:async()=>({
      id:staffId,provider_subject:directorySubject,role,active,
    })};
  };
  return {env,rest,attemptStore,sessionStore,
    limiter:async()=>true,nowMs:now,calls,attempts,sessions};
}
async function begun(deps){
  const r=response();
  await startPreviewStaffOidc(request('/api/admin/staff-oidc/start',{
    'sec-fetch-site':'same-origin',
  }),r,deps);
  assert.equal(r.statusCode,302,JSON.stringify(r.body));
  const u=new URL(r.getHeader('Location'));
  return {nonce:u.searchParams.get('nonce'),state:u.searchParams.get('state'),
    binding:r.getHeader('Set-Cookie').split(';')[0]};
}
function callbackRequest(start){
  return request('/api/admin/staff-oidc/callback?state='+
    encodeURIComponent(start.state)+'&code='+encodeURIComponent('m119-auth-code')+
    '&iss='+encodeURIComponent(issuer),{cookie:start.binding});
}
function signedToken(nonce,claims={},header={}){
  const h={alg:'RS256',kid:'m119-key',typ:'JWT',...header};
  const c={
    iss:issuer,sub:subject,aud:clientId,nonce,
    iat:Math.floor(now/1000)-20,exp:Math.floor(now/1000)+300,...claims,
  };
  const encoded=[h,c].map(value=>Buffer.from(JSON.stringify(value))
    .toString('base64url')).join('.');
  return encoded+'.'+crypto.sign('RSA-SHA256',
    Buffer.from(encoded),privateKey).toString('base64url');
}
function tokenFetch(deps,payload,{status=200,contentType='application/json'}={}){
  return async()=>{
    deps.calls.token++;
    return new Response(typeof payload==='string'?payload:JSON.stringify(payload),{
      status,headers:{'content-type':contentType},
    });
  };
}
async function submitted(deps,start,fetchImpl){
  const r=response();
  await callbackPreviewStaffOidc(callbackRequest(start),r,{
    ...deps,nowMs:now+1000,fetchImpl,
  });
  return r;
}
function rejected(deps,r){
  assert.equal(r.statusCode,401,JSON.stringify(r.body));
  assert.equal(deps.calls.issue,0);
  assert.equal(deps.sessions.size,0);
  const cookie=r.getHeader('Set-Cookie');
  assert.equal(typeof cookie,'string');
  assert.match(cookie,/^jg_staff_oidc_attempt=;.*Max-Age=0/);
  assert.equal(cookie.includes('__Host-jg_staff_session'),false);
}

test('M-119 baseline correctly signed callback creates exactly one secure staff session',async()=>{
  const deps=dependencies(),start=await begun(deps);
  const token=signedToken(start.nonce);
  const r=await submitted(deps,start,tokenFetch(deps,{
    token_type:'Bearer',access_token:'synthetic-access-token',
    id_token:token,
  }));
  assert.equal(r.statusCode,303,JSON.stringify(r.body));
  assert.equal(deps.calls.token,1);
  assert.equal(deps.calls.directory,1);
  assert.equal(deps.calls.issue,1);
  assert.equal(deps.sessions.size,1);
  assert.equal(deps.attempts.size,0);
  assert.match(r.getHeader('Set-Cookie')[1],
    /^__Host-jg_staff_session=[A-Za-z0-9_-]{43};/);
});

test('M-119 issuer, audience and nonce substitution cannot mint a session',async()=>{
  for(const claims of [
    {iss:'https://other-identity.example.test'},
    {aud:'other-staff-client'},
    {nonce:'X'.repeat(43)},
  ]){
    const deps=dependencies(),start=await begun(deps);
    const token=signedToken(start.nonce,claims);
    const r=await submitted(deps,start,tokenFetch(deps,{
      token_type:'Bearer',access_token:'synthetic-access-token',id_token:token,
    }));
    rejected(deps,r);
    assert.equal(deps.calls.token,1);
    assert.equal(deps.calls.directory,0);
  }
});

test('M-119 untrusted signature, kid and algorithm cannot mint a session',async()=>{
  for(const mode of ['signature','kid','algorithm']){
    const deps=dependencies(),start=await begun(deps);
    let token=signedToken(start.nonce,{},mode==='kid'?{kid:'other-key'}:
      mode==='algorithm'?{alg:'none'}:{});
    if(mode==='signature'){
      const parts=token.split('.');
      parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);
      token=parts.join('.');
    }
    const r=await submitted(deps,start,tokenFetch(deps,{
      token_type:'Bearer',access_token:'synthetic-access-token',id_token:token,
    }));
    rejected(deps,r);
    assert.equal(deps.calls.directory,0);
  }
});

test('M-119 expired, future-issued and future-not-before tokens are rejected',async()=>{
  const current=Math.floor(now/1000);
  for(const claims of [
    {exp:current-90},{iat:current+120},{nbf:current+120},
  ]){
    const deps=dependencies(),start=await begun(deps);
    const r=await submitted(deps,start,tokenFetch(deps,{
      token_type:'Bearer',access_token:'synthetic-access-token',
      id_token:signedToken(start.nonce,claims),
    }));
    rejected(deps,r);
    assert.equal(deps.calls.directory,0);
  }
});

test('M-119 JWT role claims cannot override inactive/mismatched staff directory',async()=>{
  for(const directory of [
    {role:'academic_auditor'},
    {active:false},
    {directorySubject:'oidc:'+'a'.repeat(64)},
  ]){
    const deps=dependencies(directory),start=await begun(deps);
    const r=await submitted(deps,start,tokenFetch(deps,{
      token_type:'Bearer',access_token:'synthetic-access-token',
      id_token:signedToken(start.nonce,{role:'academic_admin',
        email:'forged-admin@invalid.example'}),
    }));
    rejected(deps,r);
    assert.equal(deps.calls.directory,1);
    assert.equal(deps.calls.token,1);
  }
});

test('M-119 malformed, redirected and oversized token replies fail closed',async()=>{
  for(const mode of ['missing-id','wrong-media','server-500','oversized','redirect']){
    const deps=dependencies(),start=await begun(deps);
    const valid={
      token_type:'Bearer',access_token:'synthetic-access-token',
      id_token:signedToken(start.nonce),
    };
    let fetchImpl;
    if(mode==='missing-id')fetchImpl=tokenFetch(deps,{
      token_type:'Bearer',access_token:'synthetic-access-token',
    });
    if(mode==='wrong-media')fetchImpl=tokenFetch(deps,valid,{
      contentType:'text/html',
    });
    if(mode==='server-500')fetchImpl=tokenFetch(deps,valid,{status:500});
    if(mode==='oversized')fetchImpl=tokenFetch(deps,'X'.repeat(32769));
    if(mode==='redirect')fetchImpl=async()=>{
      deps.calls.token++;return Response.redirect(issuer+'/other',302);
    };
    const r=await submitted(deps,start,fetchImpl);
    rejected(deps,r);
    assert.equal(deps.calls.token,1);
    assert.equal(deps.calls.directory,0);
  }
});

test('M-119 concurrent callback replay consumes state and issues one session only',async()=>{
  const deps=dependencies(),start=await begun(deps);
  const fetchImpl=tokenFetch(deps,{
    token_type:'Bearer',access_token:'synthetic-access-token',
    id_token:signedToken(start.nonce),
  });
  const [a,b]=await Promise.all([
    submitted(deps,start,fetchImpl),submitted(deps,start,fetchImpl),
  ]);
  assert.deepEqual([a.statusCode,b.statusCode].sort(),[303,401]);
  assert.equal(deps.calls.token,1);
  assert.equal(deps.calls.directory,1);
  assert.equal(deps.calls.issue,1);
  assert.equal(deps.sessions.size,1);
  assert.equal(deps.attempts.size,0);
});

test('M-119 tests remain offline and all 10+14 production gates stay closed',()=>{
  const code=read('../server/api/_lib/staffOidcPreviewRoutes.js');
  assert.ok(code.includes("env?.JG_STAFF_OIDC_MODE!=='preview'"));
  assert.ok(code.includes("env.VERCEL_ENV!=='preview'"));
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m119-staff-oidc-negative-http.test.mjs'));
  assert.ok(read('../docs/counselor-reports/m119-staff-oidc-negative-http.md')
    .includes('Production tetap BLOCKED'));
});
