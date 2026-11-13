import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  startStaffOidcAuthorization, consumeStaffOidcCallback,
  clearStaffOidcAttemptCookie, StaffOidcFlowError,
  STAFF_OIDC_ATTEMPT_TTL_MS,
} from '../server/api/_lib/staffOidcAuthorizationFlow.js';

const nowMs=Date.parse('2026-10-26T07:00:00Z');
const config=Object.freeze({
  issuer:'https://identity.example.test',
  authorizationEndpoint:'https://identity.example.test/oauth2/authorize',
  clientId:'jurnalgenius-individual-staff',
  redirectUri:'https://staging.example.test/api/admin/staff/callback',
});
function memoryStore() {
  const rows=new Map();
  return {
    rows,
    async createIfAbsent(record) {
      if(rows.has(record.stateDigest))return false;
      rows.set(record.stateDigest,record);
      return true;
    },
    async consumeOnce({stateDigest,bindingDigest}) {
      const record=rows.get(stateDigest);
      if(!record||record.bindingDigest!==bindingDigest)return null;
      // No await between lookup and deletion: test adapter models atomic consume.
      rows.delete(stateDigest);
      return record;
    },
  };
}
function fromStart(start) {
  const uri=new URL(start.authorizationUrl);
  const browserBinding=start.setCookie.split(';')[0].split('=')[1];
  return {uri,browserBinding,callback:{
    state:uri.searchParams.get('state'),code:'synthetic-code-123456789012',
    iss:config.issuer,
  }};
}
async function newAttempt(store=memoryStore(),trusted=config) {
  const start=await startStaffOidcAuthorization({config:trusted,store,nowMs});
  return {start,store,...fromStart(start)};
}
async function denied(args) {
  await assert.rejects(consumeStaffOidcCallback(args),e=>
    e instanceof StaffOidcFlowError&&e.code==='STAFF_OIDC_ATTEMPT_REJECTED');
}

test('M-044 authorization uses PKCE S256, random nonce/state, secure Lax browser binding',async()=>{
  const {start,uri,browserBinding,store}=await newAttempt();
  assert.equal(uri.origin,'https://identity.example.test');
  assert.equal(uri.pathname,'/oauth2/authorize');
  for(const [k,v]of Object.entries({
    response_type:'code',scope:'openid',client_id:config.clientId,
    redirect_uri:config.redirectUri,code_challenge_method:'S256',
  }))assert.equal(uri.searchParams.get(k),v);
  assert.equal(uri.searchParams.get('state').length,43);
  assert.equal(uri.searchParams.get('nonce').length,43);
  assert.equal(browserBinding.length,43);
  assert.match(start.setCookie,/^jg_staff_oidc_attempt=/);
  for(const flag of ['HttpOnly','Secure','SameSite=Lax','Max-Age=300','Path=/'])
    assert.ok(start.setCookie.includes(flag),flag);
  assert.equal(start.setCookie.includes('codeVerifier'),false);
  assert.equal(start.authorizationUrl.includes('code_verifier'),false);
  assert.equal(start.authorizationUrl.includes(browserBinding),false);
  assert.equal(store.rows.size,1);
  const record=[...store.rows.values()][0];
  assert.equal(record.createdAt,nowMs);
  assert.equal(record.expiresAt-nowMs,STAFF_OIDC_ATTEMPT_TTL_MS);
  assert.equal(record.codeVerifier.length,43);
  assert.equal(record.nonce,uri.searchParams.get('nonce'));
  assert.equal(uri.searchParams.get('code_challenge'),
    crypto.createHash('sha256').update(record.codeVerifier,'ascii').digest('base64url'));
  assert.match(record.stateDigest,/^[a-f0-9]{64}$/);
  assert.match(record.bindingDigest,/^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(record).includes(browserBinding));
  assert.ok(!JSON.stringify(record).includes(uri.searchParams.get('state')));
});

test('M-044 callback supplies server-only exchange inputs once, never the staff cookie',async()=>{
  const {store,callback,browserBinding,uri}=await newAttempt();
  const result=await consumeStaffOidcCallback({
    config,store,callback,browserBinding,nowMs:nowMs+20_000,
  });
  assert.equal(result.code,callback.code);
  assert.equal(result.expectedNonce,uri.searchParams.get('nonce'));
  assert.equal(result.redirectUri,config.redirectUri);
  assert.equal(result.issuer,config.issuer);
  assert.equal(result.clientId,config.clientId);
  assert.equal(result.codeVerifier.length,43);
  assert.ok(!result.clearCookie.includes(result.codeVerifier));
  assert.equal(result.clearCookie,clearStaffOidcAttemptCookie());
  assert.match(result.clearCookie,/Max-Age=0/);
  assert.equal(store.rows.size,0);
  await denied({config,store,callback,browserBinding,nowMs:nowMs+21_000});
});

test('M-044 two concurrent callbacks cannot redeem one transaction twice',async()=>{
  const {store,callback,browserBinding}=await newAttempt();
  const args={config,store,callback,browserBinding,nowMs:nowMs+1000};
  const outcomes=await Promise.allSettled([
    consumeStaffOidcCallback(args),consumeStaffOidcCallback(args),
    consumeStaffOidcCallback(args),
  ]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(x=>x.status==='rejected').length,2);
  assert.equal(store.rows.size,0);
});

test('M-044 browser binding and state cannot be swapped across login attempts',async()=>{
  const store=memoryStore();
  const first=await newAttempt(store);
  const second=await newAttempt(store);
  assert.notEqual(first.callback.state,second.callback.state);
  assert.notEqual(first.uri.searchParams.get('nonce'),second.uri.searchParams.get('nonce'));
  assert.notEqual(first.browserBinding,second.browserBinding);
  await denied({config,store,callback:first.callback,
    browserBinding:second.browserBinding,nowMs:nowMs+1});
  await denied({config,store,callback:{...first.callback,state:second.callback.state},
    browserBinding:first.browserBinding,nowMs:nowMs+1});
  assert.equal(store.rows.size,2);
  const firstDone=await consumeStaffOidcCallback({
    config,store,callback:first.callback,browserBinding:first.browserBinding,nowMs:nowMs+1,
  });
  const secondDone=await consumeStaffOidcCallback({
    config,store,callback:second.callback,browserBinding:second.browserBinding,nowMs:nowMs+1,
  });
  assert.notEqual(firstDone.expectedNonce,secondDone.expectedNonce);
  assert.equal(store.rows.size,0);
});

test('M-044 expired attempt, future record and incorrect pinned issuer fail closed',async()=>{
  const first=await newAttempt();
  await denied({config,store:first.store,callback:first.callback,
    browserBinding:first.browserBinding,nowMs:nowMs+STAFF_OIDC_ATTEMPT_TTL_MS});
  assert.equal(first.store.rows.size,0,'expired state consumed and invalidated');
  const second=await newAttempt();
  await denied({config,store:second.store,callback:second.callback,
    browserBinding:second.browserBinding,nowMs:nowMs-1});
  const third=await newAttempt();
  await denied({config:{...config,issuer:'https://different-identity.example.test'},
    store:third.store,callback:third.callback,browserBinding:third.browserBinding,nowMs:nowMs+1});
  const fourth=await newAttempt();
  await denied({config:{...config,clientId:'another-client-app'},
    store:fourth.store,callback:fourth.callback,browserBinding:fourth.browserBinding,nowMs:nowMs+1});
});

test('M-044 reject malicious callback, authorization error, unsafe code, or missing cookie',async()=>{
  const data=await newAttempt();
  const base={config,store:data.store,callback:data.callback,
    browserBinding:data.browserBinding,nowMs:nowMs+200};
  for(const patch of [
    {callback:{...base.callback,state:'attacker-chosen'}},
    {callback:{...base.callback,code:'bad code with spaces'}},
    {callback:{...base.callback,error:'access_denied'}},
    {callback:{...base.callback,iss:'https://evil.example.test'}},
    {callback:{...base.callback,code:['array-injection']}},
    {callback:{...base.callback,state:[base.callback.state]}},
    {browserBinding:''},
    {browserBinding:'not-enough-entropy'},
    {browserBinding:[base.browserBinding]},
    {callback:null},
    {callback:{...base.callback,code:'X'.repeat(3000)}},
  ])await denied({...base,...patch});
  assert.equal(data.store.rows.size,1);
  assert.equal((await consumeStaffOidcCallback(base)).code,base.callback.code);
});

test('M-044 rejects untrusted endpoint, callback URL, missing persistent store and adapter failure',async()=>{
  const badConfigs=[
    {...config,issuer:'http://identity.example.test'},
    {...config,authorizationEndpoint:'https://attacker.example.test/oauth2/authorize'},
    {...config,authorizationEndpoint:'https://identity.example.test/oauth2/authorize?state=evil'},
    {...config,authorizationEndpoint:'https://identity.example.test/oauth2/authorize#injection'},
    {...config,redirectUri:'http://staging.example.test/api/admin/staff/callback'},
    {...config,redirectUri:'https://staging.example.test/api/admin/staff/callback?next=evil'},
    {...config,clientId:'bad value with spaces'},
  ];
  for(const badConfig of badConfigs){
    await assert.rejects(startStaffOidcAuthorization({
      config:badConfig,store:memoryStore(),nowMs,
    }),StaffOidcFlowError);
  }
  await assert.rejects(startStaffOidcAuthorization({config,nowMs}),StaffOidcFlowError);
  await assert.rejects(startStaffOidcAuthorization({
    config,store:{createIfAbsent:async()=>false},nowMs,
  }),StaffOidcFlowError);
  await assert.rejects(startStaffOidcAuthorization({
    config,store:{createIfAbsent:async()=>{throw new Error('offline');}},nowMs,
  }),StaffOidcFlowError);
  const data=await newAttempt();
  await denied({config,store:{consumeOnce:async()=>{throw new Error('offline');}},
    callback:data.callback,browserBinding:data.browserBinding,nowMs:nowMs+1});
  await denied({config,store:{consumeOnce:async()=>({...data.store.rows.values().next().value,
    redirectUri:'https://attacker.example.test/callback'})},
    callback:data.callback,browserBinding:data.browserBinding,nowMs:nowMs+1});
  await denied({config,callback:data.callback,browserBinding:data.browserBinding,nowMs:nowMs+1});
});

test('M-044 is deliberately not integrated in live legacy login or protected report routes',()=>{
  const paths=[
    '../server/api/admin/login.js',
    '../server/api/admin/academic-session.js',
    '../server/api/admin/student-report-preview.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/report-draft-archives/[id]/export.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
  ];
  for(const path of paths){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,
      /staffOidcAuthorizationFlow|startStaffOidcAuthorization|consumeStaffOidcCallback/,
      'M-044 has not been approved for live authentication');
  }
});
