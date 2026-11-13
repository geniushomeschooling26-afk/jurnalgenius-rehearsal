import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffOidcAttemptStore} from '../server/api/_lib/staffOidcAttemptStore.js';
import {startStaffOidcAuthorization,consumeStaffOidcCallback,StaffOidcFlowError}
  from '../server/api/_lib/staffOidcAuthorizationFlow.js';

// Real PostgREST + ephemeral PostgreSQL ONLY. Never targets Supabase/Vercel.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32)
  throw new Error('M045_ONLY_ISOLATED_POSTGREST_ALLOWED');
const now=Math.floor(Date.now()/1000);
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const token=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const config={
  issuer:'https://identity.example.test',
  authorizationEndpoint:'https://identity.example.test/authorize',
  clientId:'jurnalgenius-academic-staff',
  redirectUri:'https://staging.example.test/api/admin/staff/callback',
};
async function rest(path,options={}) {
  const response=await fetch(base+'/'+path,{
    ...options,redirect:'manual',
    headers:{...options.headers,Authorization:'Bearer '+token},
  });
  return response;
}
const store=makeStaffOidcAttemptStore({rest});
function callbackFor(start){
  const u=new URL(start.authorizationUrl);
  return {
    callback:{state:u.searchParams.get('state'),code:'fictitious-auth-code',
      iss:config.issuer},
    browserBinding:start.setCookie.split(';')[0].split('=')[1],
    nonce:u.searchParams.get('nonce'),
  };
}
async function status(path,body,authenticated=false){
  const r=await fetch(base+'/'+path,{method:'POST',redirect:'manual',
    headers:{'Content-Type':'application/json',
      ...(authenticated?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(body)});
  return r.status;
}
test('M-045 private functions cannot be executed by anon PostgREST role',async()=>{
  assert.ok([401,403,404].includes(await status('rpc/m045_create_staff_oidc_attempt',{p_record:{}})));
  assert.ok([401,403,404].includes(await status('rpc/m045_consume_staff_oidc_attempt',
    {p_state_digest:'a'.repeat(64),p_binding_digest:'b'.repeat(64)})));
  const data=await fetch(base+'/m045_oidc_attempts?select=state_digest',
    {headers:{Accept:'application/json'}});
  assert.ok([401,403,404].includes(data.status));
});

test('M-045 real PostgREST supports OIDC PKCE start and one-time atomic callback',async()=>{
  const start=await startStaffOidcAuthorization({config,store});
  const {callback,browserBinding,nonce}=callbackFor(start);
  const result=await consumeStaffOidcCallback({
    config,store,callback,browserBinding,
  });
  assert.equal(result.expectedNonce,nonce);
  assert.equal(result.code,'fictitious-auth-code');
  assert.equal(result.codeVerifier.length,43);
  await assert.rejects(consumeStaffOidcCallback({
    config,store,callback,browserBinding,
  }),StaffOidcFlowError);
});

test('M-045 12 concurrent real PostgREST callbacks have exactly one winner',async()=>{
  const start=await startStaffOidcAuthorization({config,store});
  const {callback,browserBinding}=callbackFor(start);
  const res=await Promise.allSettled(Array.from({length:12},
    ()=>consumeStaffOidcCallback({config,store,callback,browserBinding})));
  const successes=res.filter(x=>x.status==='fulfilled');
  const rejects=res.filter(x=>x.status==='rejected');
  assert.equal(successes.length,1,JSON.stringify(res.map(x=>x.status)));
  assert.equal(rejects.length,11);
  assert.ok(rejects.every(x=>x.reason instanceof StaffOidcFlowError));
});

test('M-045 wrong browser binding cannot consume a transaction',async()=>{
  const start=await startStaffOidcAuthorization({config,store});
  const {callback,browserBinding}=callbackFor(start);
  await assert.rejects(consumeStaffOidcCallback({
    config,store,callback,browserBinding:'Z'.repeat(43),
  }),StaffOidcFlowError);
  assert.ok(await consumeStaffOidcCallback({config,store,callback,browserBinding}));
});

test('M-045 duplicate create cannot overwrite verifier/nonce of existing state',async()=>{
  const stamp=Date.now();
  const digest='a'.repeat(63)+'4';
  const original={
    stateDigest:digest,bindingDigest:'b'.repeat(64),nonce:'N'.repeat(43),
    codeVerifier:'V'.repeat(43),issuer:config.issuer,clientId:config.clientId,
    redirectUri:config.redirectUri,createdAt:stamp,expiresAt:stamp+300000,
  };
  assert.equal(await store.createIfAbsent(original),true);
  assert.equal(await store.createIfAbsent({...original,
    nonce:'X'.repeat(43),codeVerifier:'Y'.repeat(43)}),false);
  const consumed=await store.consumeOnce({stateDigest:digest,bindingDigest:'b'.repeat(64)});
  assert.equal(consumed.nonce,original.nonce);
  assert.equal(consumed.codeVerifier,original.codeVerifier);
  assert.equal(await store.consumeOnce({stateDigest:digest,bindingDigest:'b'.repeat(64)}),null);
});

test('M-045 real SQL refuses malformed create even if adapter were bypassed',async()=>{
  const invalid={
    stateDigest:'f'.repeat(64),bindingDigest:'c'.repeat(64),
    nonce:'N'.repeat(43),codeVerifier:'V'.repeat(43),
    issuer:config.issuer,clientId:config.clientId,redirectUri:config.redirectUri,
    createdAt:Date.now()-900000,expiresAt:Date.now()-600000,
  };
  const expired=await status('rpc/m045_create_staff_oidc_attempt',{p_record:invalid},true);
  assert.equal(expired,400);
  const unknown=await status('rpc/m045_create_staff_oidc_attempt',{
    p_record:{...invalid,createdAt:Date.now(),expiresAt:Date.now()+300000,unknown:'sensitive'},
  },true);
  assert.equal(unknown,400);
});
