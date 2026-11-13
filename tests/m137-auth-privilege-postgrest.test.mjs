// M-137 disposable-only composed auth/store proof. No hosted requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';
import {makeStaffOidcAttemptStore} from '../server/api/_lib/staffOidcAttemptStore.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M137_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000),signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const calls=[];
async function rest(path,opts={}){
  const result=await fetch(base+'/'+path,{method:opts.method||'GET',signal:AbortSignal.timeout(12000),redirect:'error',
    headers:{Authorization:'Bearer '+jwt,...opts.headers},...(opts.body===undefined?{}:{body:opts.body})});
  calls.push({path,status:result.status});return result;
}
async function rpc(name,data){return rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<100;i++){
  const r=await rpc('m045_consume_staff_oidc_attempt',{p_state_digest:'0'.repeat(64),p_binding_digest:'0'.repeat(64)});
  if(r.status===200)break;
  if(i===99)throw Error('M137_SCHEMA_NOT_READY');await pause(100);
}
test('M-137 actual M-045 attempt store works atomically but raw verifier read is still granted',async()=>{
  const store=makeStaffOidcAttemptStore({rest}),createdAt=Date.now();
  const record={stateDigest:'a'.repeat(64),bindingDigest:'b'.repeat(64),nonce:'A'.repeat(43),
    codeVerifier:'B'.repeat(43),issuer:'https://m137-idp.example',clientId:'synthetic-m137-client',
    redirectUri:'https://m137-app.example/api/admin/staff-oidc/callback',createdAt,expiresAt:createdAt+300000};
  assert.equal(await store.createIfAbsent(record),true);
  assert.equal(await store.createIfAbsent(record),false);
  const raw=await rest('m045_oidc_attempts?state_digest=eq.'+record.stateDigest+'&select=code_verifier');
  assert.equal(raw.status,200);assert.deepEqual(await raw.json(),[{code_verifier:record.codeVerifier}]);
  const input={stateDigest:record.stateDigest,bindingDigest:record.bindingDigest};
  const won=await Promise.all([store.consumeOnce(input),store.consumeOnce(input)]);
  assert.equal(won.filter(Boolean).length,1);assert.deepEqual(won.find(Boolean),record);
  assert.equal(await store.consumeOnce(input),null);
});
test('M-137 actual current session adapter fails after M-105; raw identities and sessions stay denied',async()=>{
  const store=makeStaffSessionStore({rest}),digest='a'.repeat(64),staff='47000000-0000-4000-8000-000000000001';
  const before=calls.length;
  for(const op of [()=>store.issue(digest,staff),()=>store.resolve(digest),()=>store.revoke(digest),()=>store.revokeAll(staff)])
    await assert.rejects(op,/M047_STAFF_SESSION_STORE_UNAVAILABLE/);
  assert.deepEqual(calls.slice(before).map(c=>c.path),['rpc/m047_issue_staff_session','rpc/m047_resolve_staff_session','rpc/m047_revoke_staff_session','rpc/m047_revoke_all_staff_sessions']);
  for(const call of calls.slice(before))assert.ok([401,403,404].includes(call.status),JSON.stringify(call));
  const raw=await rest('m047_staff_sessions?select=session_digest&limit=0');
  assert.ok([401,403].includes(raw.status),String(raw.status));
});
test('M-137 directory lookup is absent; restricted M-112 resolver remains callable, no legacy regrant',async()=>{
  const absent=await rpc('m117_lookup_active_staff_by_oidc_subject',{p_provider_subject:'oidc:'+'a'.repeat(64)});
  assert.equal(absent.status,404);assert.equal((await absent.json()).code,'PGRST202');
  const available=await rpc('m112_resolve_staff_session',{p_digest:'0'.repeat(64)});
  assert.equal(available.status,200);assert.equal(await available.json(),null);
});
