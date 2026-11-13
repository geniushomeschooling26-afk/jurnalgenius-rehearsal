import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  startStaffOidcAuthorization,consumeStaffOidcCallback,
} from '../server/api/_lib/staffOidcAuthorizationFlow.js';
import {exchangeAndResolveStaffOidc} from '../server/api/_lib/staffOidcTokenExchange.js';
import {
  issueVerifiedStaffSession,resolveStaffSession,revokeStaffSession,
  clearStaffSessionCookie,StaffSessionError,STAFF_SESSION_COOKIE,
} from '../server/api/_lib/staffIndividualSession.js';

const nowMs=Date.parse('2026-10-26T11:00:00Z'),now=Math.floor(nowMs/1000);
const config={
  issuer:'https://identity.example.test',
  authorizationEndpoint:'https://identity.example.test/authorize',
  clientId:'jurnalgenius-individual-staff',
  redirectUri:'https://staging.example.test/admin/staff/callback',
};
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const key=publicKey.export({format:'jwk'});
const jwks={keys:[{kty:'RSA',kid:'m047-unit-key',alg:'RS256',n:key.n,e:key.e}]};
const staffId='47000000-0000-4000-8000-000000000001';
const providerSubject='oidc:'+crypto.createHash('sha256')
  .update(config.issuer+'\0'+'fictitious-staff-047').digest('hex');
function jwt(nonce){
  const input=[
    {alg:'RS256',kid:'m047-unit-key',typ:'JWT'},
    {iss:config.issuer,sub:'fictitious-staff-047',aud:config.clientId,
      nonce,iat:now-30,exp:now+400},
  ].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.');
  return input+'.'+crypto.sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
}
async function verified(){
  let pending;
  const attemptStore={
    async createIfAbsent(row){pending=row;return true;},
    async consumeOnce({stateDigest,bindingDigest}){
      if(!pending||pending.stateDigest!==stateDigest
        ||pending.bindingDigest!==bindingDigest)return null;
      const row=pending;pending=null;return row;
    },
  };
  const created=await startStaffOidcAuthorization({config,store:attemptStore,nowMs});
  const url=new URL(created.authorizationUrl);
  const binding=created.setCookie.split(';')[0].split('=')[1];
  const consumed=await consumeStaffOidcCallback({
    config,store:attemptStore,
    callback:{state:url.searchParams.get('state'),code:'m047-fictitious-auth-code'},
    browserBinding:binding,nowMs:nowMs+1000,
  });
  return exchangeAndResolveStaffOidc({
    consumed,tokenEndpoint:'https://identity.example.test/oauth2/token',jwks,
    nowMs:nowMs+2000,
    fetchImpl:async()=>new Response(JSON.stringify({
      token_type:'Bearer',access_token:'synthetic-access-token-047',
      id_token:jwt(url.searchParams.get('nonce')),
    }),{status:200,headers:{'content-type':'application/json'}}),
    lookupStaff:async subject=>subject===providerSubject?{
      id:staffId,provider_subject:subject,active:true,role:'academic_admin',
    }:null,
  });
}
function inMemoryStore(){
  const sessions=new Map();
  const actor={active:true,role:'academic_admin',authEpoch:0};
  return {
    sessions,actor,issueCount:0,
    async issue(digest,id){
      this.issueCount++;
      if(id!==staffId||!actor.active||sessions.has(digest))return false;
      sessions.set(digest,{id,role:actor.role,authEpoch:actor.authEpoch,revoked:false});
      return true;
    },
    async resolve(digest){
      const s=sessions.get(digest);
      if(!s||s.revoked||!actor.active||s.role!==actor.role
        ||s.authEpoch!==actor.authEpoch)return null;
      return {staffId:s.id,role:s.role};
    },
    async revoke(digest){
      const s=sessions.get(digest);
      if(!s||s.revoked)return false;
      s.revoked=true;return true;
    },
  };
}
function request(header){return {headers:{cookie:header}};}

test('M-047 signed OIDC proof issues one opaque host-only cookie; DB sees hash only',async()=>{
  const evidence=await verified();
  const store=inMemoryStore();
  const result=await issueVerifiedStaffSession(evidence,{store});
  assert.equal(result.expiresInSeconds,3600);
  const cookie=result.setCookie;
  assert.match(cookie,new RegExp('^'+STAFF_SESSION_COOKIE+'=[A-Za-z0-9_-]{43};'));
  for(const prop of ['HttpOnly','Secure','SameSite=Strict','Max-Age=3600','Path=/'])
    assert.ok(cookie.includes(prop),prop);
  assert.equal(cookie.includes('Domain='),false);
  assert.equal(store.sessions.size,1);
  const secret=cookie.split(';')[0].split('=')[1];
  const key=[...store.sessions.keys()][0];
  assert.match(key,/^[a-f0-9]{64}$/);
  assert.equal(key.includes(secret),false);
  assert.equal(key,crypto.createHash('sha256')
    .update('jurnalgenius:staff-session:v1:'+secret).digest('hex'));
  assert.equal(JSON.stringify([...store.sessions]).includes(secret),false);
  assert.deepEqual(await resolveStaffSession(request(cookie),{store}),
    {staffId,role:'academic_admin'});
  await assert.rejects(issueVerifiedStaffSession(evidence,{store}),StaffSessionError);
});

test('M-047 forged browser claims cannot issue a session or request auditor role',async()=>{
  const store=inMemoryStore();
  await assert.rejects(issueVerifiedStaffSession({
    staffId,role:'academic_admin',providerSubject,
  },{store}),StaffSessionError);
  assert.equal(store.sessions.size,0);
  const evidence=await verified();
  const issued=await issueVerifiedStaffSession(evidence,{store});
  assert.equal(await resolveStaffSession(request(issued.setCookie),{
    store,requiredRole:'academic_auditor',
  }),null);
  await assert.rejects(resolveStaffSession(request(issued.setCookie),{
    store,requiredRole:'report_publisher',
  }),StaffSessionError);
});

test('M-047 live role change and deactivation immediately block previous cookie',async()=>{
  const store=inMemoryStore();
  const issued=await issueVerifiedStaffSession(await verified(),{store});
  const req=request(issued.setCookie);
  assert.ok(await resolveStaffSession(req,{store}));
  store.actor.role='academic_auditor';store.actor.authEpoch++;
  assert.equal(await resolveStaffSession(req,{store}),null);
  store.actor.role='academic_admin';store.actor.authEpoch++;
  assert.equal(await resolveStaffSession(req,{store}),null,
    'role reversal cannot revive a former login');
  store.actor.active=false;store.actor.authEpoch++;
  assert.equal(await resolveStaffSession(req,{store}),null);
  store.actor.active=true;store.actor.authEpoch++;
  assert.equal(await resolveStaffSession(req,{store}),null,
    'reactivation cannot revive a session from before disable');
});

test('M-047 logout revokes opaque server session and clears browser cookie',async()=>{
  const store=inMemoryStore();
  const issued=await issueVerifiedStaffSession(await verified(),{store});
  const req=request(issued.setCookie);
  const out=await revokeStaffSession(req,{store});
  assert.equal(out.revoked,true);
  assert.equal(out.clearCookie,clearStaffSessionCookie());
  assert.match(out.clearCookie,/Max-Age=0/);
  assert.equal(await resolveStaffSession(req,{store}),null);
  const repeated=await revokeStaffSession(req,{store});
  assert.equal(repeated.revoked,false);
  const absent=await revokeStaffSession(request('unrelated=value'),{store});
  assert.equal(absent.revoked,false);
});

test('M-047 invalid, duplicate, attacker-chosen cookies are never accepted',async()=>{
  const store=inMemoryStore();
  const issued=await issueVerifiedStaffSession(await verified(),{store});
  const c=issued.setCookie.split(';')[0];
  for(const header of [
    '',STAFF_SESSION_COOKIE+'=fake',
    c+'; '+c,
    STAFF_SESSION_COOKIE+'='+'A'.repeat(43),
    STAFF_SESSION_COOKIE+'='+'A'.repeat(43)+'?x=1',
    'other=abc',
  ]){
    assert.equal(await resolveStaffSession(request(header),{store}),null);
  }
  assert.deepEqual(await resolveStaffSession(request('pref=ok; '+c),{store}),
    {staffId,role:'academic_admin'});
  assert.equal(await resolveStaffSession({headers:{cookie:['array',c]}},{store}),null);
});

test('M-047 store failure denies issuance, request authentication and logout',async()=>{
  const evidence=await verified();
  await assert.rejects(issueVerifiedStaffSession(evidence,{
    store:{issue:async()=>{throw new Error('DB offline');}},
  }),StaffSessionError);
  const store=inMemoryStore();
  const issued=await issueVerifiedStaffSession(await verified(),{store});
  const broken={
    resolve:async()=>{throw new Error('DB offline');},
    revoke:async()=>{throw new Error('DB offline');},
  };
  await assert.rejects(resolveStaffSession(request(issued.setCookie),{store:broken}),
    StaffSessionError);
  await assert.rejects(revokeStaffSession(request(issued.setCookie),{store:broken}),
    StaffSessionError);
});

test('M-047 no live login or academic endpoint imports inactive staff session helper',()=>{
  for(const path of [
    '../server/api/admin/login.js',
    '../server/api/admin/academic-session.js',
    '../server/api/admin/student-report-preview.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
  ]){
    const src=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(src,/staffIndividualSession|staffSessionStore|m047_/);
  }
});
