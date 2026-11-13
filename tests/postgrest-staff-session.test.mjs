import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';

// Network target is restricted to real disposable PostgREST on CI loopback.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32)
  throw Error('M047_TEST_REQUIRES_EPHEMERAL_POSTGREST');
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const seconds=Math.floor(Date.now()/1000);
const input=encode({alg:'HS256',typ:'JWT'})+'.'+encode({
  role:'service_role',iat:seconds,exp:seconds+1800});
const jwt=input+'.'+crypto.createHmac('sha256',secret).update(input).digest('base64url');
async function rest(path,opts={}){
  return fetch(base+'/'+path,{
    ...opts,redirect:'manual',
    headers:{...opts.headers,Authorization:'Bearer '+jwt},
  });
}
const store=makeStaffSessionStore({rest});
const admin='47000000-0000-4000-8000-000000000001';
const auditor='47000000-0000-4000-8000-000000000002';
const inactive='47000000-0000-4000-8000-000000000003';
const hash=()=>crypto.randomBytes(32).toString('hex');
async function anonymous(path,payload){
  const response=await fetch(base+'/rpc/'+path,{
    method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  });
  return response.status;
}

test('M-047 PostgREST forbids anon reading sessions, issuing and revoking',async()=>{
  const list=await fetch(base+'/m047_staff_sessions?select=session_digest');
  assert.ok([401,403,404].includes(list.status));
  for(const [fn,args] of [
    ['m047_issue_staff_session',{p_session_digest:hash(),p_staff_id:admin}],
    ['m047_resolve_staff_session',{p_session_digest:hash()}],
    ['m047_revoke_staff_session',{p_session_digest:hash()}],
    ['m047_revoke_all_staff_sessions',{p_staff_id:admin}],
  ]){
    const status=await anonymous(fn,args);
    assert.ok([401,403,404].includes(status),fn+' leaked to anon '+status);
  }
});

test('M-047 individual admin and auditor session role resolved from active DB identity',async()=>{
  const a=hash(),b=hash();
  assert.equal(await store.issue(a,admin),true);
  assert.equal(await store.issue(b,auditor),true);
  assert.deepEqual(await store.resolve(a),{staffId:admin,role:'academic_admin'});
  assert.deepEqual(await store.resolve(b),{staffId:auditor,role:'academic_auditor'});
  assert.equal(await store.issue(a,auditor),false,'collision cannot transfer session ownership');
  assert.deepEqual(await store.resolve(a),{staffId:admin,role:'academic_admin'});
  assert.equal(await store.issue(hash(),inactive),false,'inactive staff denied');
  assert.equal(await store.resolve(hash()),null,'unknown digest denied');
  assert.equal(await store.revoke(a),true);
  assert.equal(await store.resolve(a),null);
  assert.equal(await store.revoke(a),false);
  assert.deepEqual(await store.resolve(b),{staffId:auditor,role:'academic_auditor'});
  assert.equal(await store.revoke(b),true);
});

test('M-047 10 parallel server revocations of one session have exactly one winner',async()=>{
  const digest=hash();
  assert.equal(await store.issue(digest,admin),true);
  const result=await Promise.all(Array.from({length:10},()=>store.revoke(digest)));
  assert.equal(result.filter(Boolean).length,1);
  assert.equal(result.filter(v=>v===false).length,9);
  assert.equal(await store.resolve(digest),null);
});

test('M-047 server-side revokeAll invalidates one staff without affecting another',async()=>{
  const a=hash(),b=hash(),c=hash();
  assert.equal(await store.issue(a,admin),true);
  assert.equal(await store.issue(b,admin),true);
  assert.equal(await store.issue(c,auditor),true);
  assert.equal(await store.revokeAll(admin),2);
  assert.equal(await store.resolve(a),null);
  assert.equal(await store.resolve(b),null);
  assert.deepEqual(await store.resolve(c),{staffId:auditor,role:'academic_auditor'});
  assert.equal(await store.revokeAll(admin),0);
  assert.equal(await store.revoke(c),true);
});

test('M-047 store fails closed when PostgREST is offline or malformed',async()=>{
  const offline=makeStaffSessionStore({rest:async()=>{throw Error('offline');}});
  await assert.rejects(offline.issue(hash(),admin),/M047_STAFF_SESSION_STORE_UNAVAILABLE/);
  await assert.rejects(offline.resolve(hash()),/M047_STAFF_SESSION_STORE_UNAVAILABLE/);
  await assert.rejects(offline.revoke(hash()),/M047_STAFF_SESSION_STORE_UNAVAILABLE/);
  const malformed=makeStaffSessionStore({
    rest:async()=>({ok:true,status:200,json:async()=>({staffId:admin,role:'publisher'})}),
  });
  await assert.rejects(malformed.resolve(hash()),/M047_STAFF_SESSION_STORE_UNAVAILABLE/);
  await assert.rejects(store.revoke('untrusted-cookie'),/M047_STAFF_SESSION_STORE_UNAVAILABLE/);
});
