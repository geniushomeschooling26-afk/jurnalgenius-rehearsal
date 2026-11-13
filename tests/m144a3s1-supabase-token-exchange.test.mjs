import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startStaffOidcAuthorization,consumeStaffOidcCallback} from '../server/api/_lib/staffOidcAuthorizationFlow.js';
import {exchangeAndResolveStaffOidc,StaffOidcExchangeError} from '../server/api/_lib/staffOidcTokenExchange.js';
import {issueVerifiedStaffSession,resolveStaffSession,revokeStaffSession,StaffSessionError} from '../server/api/_lib/staffIndividualSession.js';

// Provider-shaped fixture only: no real Supabase connection, credentials or accounts.
const fixture=JSON.parse(readFileSync(new URL('./fixtures/m144a3s1-supabase-oauth-response.json',import.meta.url),'utf8'));
const nowMs=Date.parse('2026-11-13T08:00:00Z'),seconds=nowMs/1000;
const issuer='https://synthetic-supabase.example.test/auth/v1';
const config={issuer,authorizationEndpoint:issuer+'/oauth/authorize',clientId:'144a3000-0000-4000-8000-000000000001',redirectUri:'https://preview.example.test/api/admin/staff-oidc/callback'};
const endpoint=issuer+'/oauth/token',sub='144a3000-0000-4000-8000-000000000002';
const providerSubject='oidc:'+crypto.createHash('sha256').update(issuer+'\0'+sub).digest('hex');
const staff={id:'144a3000-0000-4000-8000-000000000003',provider_subject:providerSubject,role:'academic_admin',active:true};
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const key=publicKey.export({format:'jwk'}),jwks={keys:[{kty:'RSA',kid:'m144a3s1-test',alg:'RS256',use:'sig',n:key.n,e:key.e}]};
function signed(nonce,claims={},header={}){
  const input=[{alg:'RS256',kid:'m144a3s1-test',typ:'JWT',...header},
    {iss:issuer,sub,aud:config.clientId,nonce,iat:seconds,exp:seconds+3600,...claims}]
    .map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
  return input+'.'+crypto.sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
}
async function proof(){
  let pending;
  const store={async createIfAbsent(r){if(pending)return false;pending=r;return true;},
    async consumeOnce({stateDigest,bindingDigest}){if(!pending||pending.stateDigest!==stateDigest||pending.bindingDigest!==bindingDigest)return null;const r=pending;pending=null;return r;}};
  const started=await startStaffOidcAuthorization({config,store,nowMs});
  const url=new URL(started.authorizationUrl),nonce=url.searchParams.get('nonce');
  const binding=started.setCookie.split(';')[0].split('=')[1];
  const callback={state:url.searchParams.get('state'),code:'synthetic-oauth-code-m144a3s1',iss:issuer};
  const consumed=await consumeStaffOidcCallback({config,store,callback,browserBinding:binding,nowMs:nowMs+1000});
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(url.searchParams.get('code_challenge'),crypto.createHash('sha256').update(consumed.codeVerifier,'ascii').digest('base64url'));
  assert.equal(url.searchParams.get('scope'),'openid');
  await assert.rejects(consumeStaffOidcCallback({config,store,callback,browserBinding:binding,nowMs:nowMs+1000}));
  return {consumed,nonce};
}
function body(p,change={}){return {...fixture,id_token:signed(p.nonce),...change};}
function response(value,options={}){return new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'},...options});}
function args(p,value,other={}){
  return {consumed:p.consumed,tokenEndpoint:endpoint,jwks,nowMs:nowMs+2000,
    lookupStaff:async s=>s===providerSubject?staff:null,fetchImpl:async()=>response(value),...other};
}
async function denied(a){await assert.rejects(exchangeAndResolveStaffOidc(a),e=>e instanceof StaffOidcExchangeError&&e.code==='STAFF_OIDC_EXCHANGE_REJECTED');}

test('M144A3-S1 Supabase-shaped lowercase bearer exchanges code and PKCE, returns only verified staff',async()=>{
  const p=await proof(),value=body(p);let calls=0;
  const a=args(p,value,{fetchImpl:async(url,req)=>{
    calls++;assert.equal(url,endpoint);assert.equal(req.method,'POST');assert.equal(req.redirect,'error');
    assert.equal(req.credentials,'omit');assert.equal(req.cache,'no-store');assert.equal(req.headers.Authorization,undefined);
    const params=new URLSearchParams(req.body);
    assert.deepEqual([...params.keys()].sort(),['client_id','code','code_verifier','grant_type','redirect_uri']);
    assert.equal(params.get('code_verifier'),p.consumed.codeVerifier);assert.equal(params.get('code'),p.consumed.code);
    assert.equal(params.get('client_id'),config.clientId);assert.equal(params.get('redirect_uri'),config.redirectUri);
    assert.equal(params.get('grant_type'),'authorization_code');return response(value);
  }});
  const result=await exchangeAndResolveStaffOidc(a);
  assert.deepEqual(result,{staffId:staff.id,role:'academic_admin',providerSubject});assert.ok(Object.isFrozen(result));
  for(const secret of [value.access_token,value.refresh_token,value.id_token,p.consumed.codeVerifier,p.consumed.code])assert.ok(!JSON.stringify(result).includes(secret));
  await denied(a);assert.equal(calls,1);
});
test('M144A3-S1 only ASCII bearer case variants accepted without trimming',async()=>{
  for(const token_type of ['Bearer','bearer','BEARER','bEaReR']){const p=await proof();assert.equal((await exchangeAndResolveStaffOidc(args(p,body(p,{token_type})))).staffId,staff.id);}
  for(const token_type of ['Basic','DPoP','', ' bearer','bearer ','Bearer\n','bearer\u0000','bearer token','beаrer',null,0,true,[],{},undefined]){
    const p=await proof();let lookups=0;await denied(args(p,body(p,{token_type}),{lookupStaff:async()=>{lookups++;return staff;}}));assert.equal(lookups,0);
  }
});
test('M144A3-S1 lowercase bearer does not bypass signature, issuer, audience, nonce, algorithm or lifetime',async()=>{
  for(const make of [p=>signed(p.nonce,{iss:'https://other.example.test/auth/v1'}),p=>signed(p.nonce,{aud:'wrong-client'}),p=>signed('N'.repeat(43)),p=>signed(p.nonce,{exp:seconds-100}),p=>signed(p.nonce,{exp:seconds+3601}),p=>signed(p.nonce,{}, {alg:'none'}),p=>signed(p.nonce,{}, {kid:'unknown'}),p=>{const parts=signed(p.nonce).split('.');const sig=Buffer.from(parts[2],'base64url');sig[0]^=1;return parts[0]+'.'+parts[1]+'.'+sig.toString('base64url');}]){
    const p=await proof();let lookups=0;await denied(args(p,body(p,{id_token:make(p)}),{lookupStaff:async()=>{lookups++;return staff;}}));assert.equal(lookups,0);
  }
  const p=await proof();await denied(args(p,body(p),{jwks:{keys:[]}}));
});
test('M144A3-S1 lowercase bearer still rejects missing/invalid ID token, access token, expiry and response errors',async()=>{
  for(const change of [{id_token:undefined},{id_token:'invalid'},{access_token:undefined},{access_token:'short'},{expires_in:0},{expires_in:'3600'},{expires_in:86401},{error:'invalid_grant'},{refresh_token:'X'.repeat(33000)}]){
    const p=await proof();let lookups=0;await denied(args(p,body(p,change),{lookupStaff:async()=>{lookups++;return staff;}}));assert.equal(lookups,0);
  }
  const p=await proof();await denied(args(p,body(p),{fetchImpl:async()=>response(body(p),{headers:{'content-type':'text/html'}})}));
});
test('M144A3-S1 Supabase-shaped role claims never override directory; inactive and unknown staff denied',async()=>{
  for(const entry of [null,{...staff,active:false},{...staff,role:'academic_auditor'},{...staff,provider_subject:'oidc:'+'f'.repeat(64)}]){
    const p=await proof();await denied(args(p,body(p,{id_token:signed(p.nonce,{role:'academic_admin',email:'fake@example.invalid',user_metadata:{role:'academic_admin'}})}),{lookupStaff:async()=>entry}));
  }
  const p=await proof();await denied(args(p,body(p),{lookupStaff:async()=>{throw Error('synthetic directory unavailable');}}));
});
test('M144A3-S1 failed exchange burns proof and never follows non-pinned endpoint',async()=>{
  const p=await proof();let calls=0;const fetchImpl=async()=>{calls++;return response(body(p));};
  await denied(args(p,body(p),{tokenEndpoint:'https://other.example.test/oauth/token',fetchImpl}));
  await denied(args(p,body(p),{fetchImpl}));assert.equal(calls,0);
  const q=await proof();const invalid=args(q,body(q,{token_type:'DPoP'}));await denied(invalid);
  await denied(args(q,body(q),{fetchImpl}));assert.equal(calls,0);
});
test('M144A3-S1 valid Supabase-shaped proof issues one opaque session and revokes without provider token exposure',async()=>{
  const p=await proof(),value=body(p),evidence=await exchangeAndResolveStaffOidc(args(p,value));let row=null,issued=0;
  const store={async issue(digest,id,subject,role){issued++;assert.match(digest,/^[a-f0-9]{64}$/);assert.equal(id,staff.id);assert.equal(subject,providerSubject);row={digest,staffId:id,role};return true;},
    async resolve(d){return row?.digest===d?{staffId:row.staffId,role:row.role}:null;},async revoke(d){if(row?.digest!==d)return false;row=null;return true;}};
  await assert.rejects(issueVerifiedStaffSession({...evidence},{store}),StaffSessionError);assert.equal(issued,0);
  const result=await issueVerifiedStaffSession(evidence,{store});assert.equal(issued,1);
  assert.match(result.setCookie,/^__Host-jg_staff_session=[A-Za-z0-9_-]{43};/);
  for(const flag of ['HttpOnly','Secure','SameSite=Strict','Max-Age=3600','Path=/'])assert.ok(result.setCookie.includes(flag));
  for(const secret of [value.access_token,value.refresh_token,value.id_token,p.consumed.codeVerifier])assert.ok(!JSON.stringify({result,row}).includes(secret));
  await assert.rejects(issueVerifiedStaffSession(evidence,{store}),StaffSessionError);assert.equal(issued,1);
  const req={headers:{cookie:result.setCookie.split(';')[0]}};assert.deepEqual(await resolveStaffSession(req,{store}),{staffId:staff.id,role:'academic_admin'});
  assert.equal((await revokeStaffSession(req,{store})).revoked,true);assert.equal(await resolveStaffSession(req,{store}),null);
});
