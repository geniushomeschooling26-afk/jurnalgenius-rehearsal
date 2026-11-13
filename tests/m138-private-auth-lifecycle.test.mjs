import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeM138StaffSessionStore} from '../server/api/_lib/staffSessionM138.js';
import {makeM138StaffOidcAttemptStore} from '../server/api/_lib/staffOidcAttemptM138.js';
import {startPreviewStaffOidc,callbackPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const digest='a'.repeat(64),subject='oidc:'+'b'.repeat(64),actor='47000000-0000-4000-8000-000000000001';
const json=value=>({status:200,ok:true,json:async()=>value});
test('M-138 issue binds digest to exact verified staff id, issuer-bound subject and role; no raw or legacy fallback',async()=>{
 const calls=[],store=makeM138StaffSessionStore({rest:async(path,opts)=>{calls.push([path,JSON.parse(opts.body)]);return json(true);}});
 assert.equal(await store.issue(digest,actor,subject,'academic_admin'),true);
 assert.deepEqual(calls,[['rpc/m138_issue_staff_session',{p_session_digest:digest,p_staff_id:actor,p_provider_subject:subject,p_expected_role:'academic_admin'}]]);
 for(const args of [[digest,actor],[digest,actor,subject,'academic_auditor'],['bad',actor,subject,'academic_admin'],[digest,actor,'raw-sub','academic_admin']])
  await assert.rejects(()=>store.issue(...args),/M138_STAFF_SESSION_STORE_UNAVAILABLE/);
 assert.equal(calls.length,1);assert.equal(store.revokeAll,undefined);
});
test('M-138 strict resolver and revoke reject malformed replies and transport failures, no fallback',async()=>{
 for(const value of [null,{},[],{staffId:actor,role:'academic_admin',extra:true}]){
  const store=makeM138StaffSessionStore({rest:async()=>json(value)});
  if(value===null)assert.equal(await store.resolve(digest),null);
  else await assert.rejects(()=>store.resolve(digest));
  await assert.rejects(()=>store.revoke(digest));
 }
 const calls=[],store=makeM138StaffSessionStore({rest:async(path)=>{calls.push(path);return json(path.endsWith('resolve_staff_session')?{staffId:actor,role:'academic_admin'}:true);}});
 assert.deepEqual(await store.resolve(digest),{staffId:actor,role:'academic_admin'});assert.equal(await store.revoke(digest),true);
 assert.deepEqual(calls,['rpc/m138_resolve_staff_session','rpc/m138_revoke_staff_session']);
 const unavailable=makeM138StaffSessionStore({rest:async()=>{throw Error('outage');}});
 await assert.rejects(()=>unavailable.resolve(digest));await assert.rejects(()=>unavailable.revoke(digest));
});
test('M-138 OIDC attempt adapter uses only private wrapper names and strict one-time response',async()=>{
 const now=Date.now(),record={stateDigest:digest,bindingDigest:'c'.repeat(64),nonce:'A'.repeat(43),codeVerifier:'B'.repeat(43),
  issuer:'https://idp.example',clientId:'m138-synthetic-client',redirectUri:'https://app.example/api/admin/staff-oidc/callback',createdAt:now,expiresAt:now+300000};
 const calls=[],store=makeM138StaffOidcAttemptStore({rest:async(path,opts)=>{calls.push(path);return json(path.endsWith('create_oidc_attempt')?true:record);}});
 assert.equal(await store.createIfAbsent(record),true);assert.deepEqual(await store.consumeOnce(record),record);
 assert.deepEqual(calls,['rpc/m138_create_oidc_attempt','rpc/m138_consume_oidc_attempt']);
 await assert.rejects(()=>store.createIfAbsent({...record,unexpected:true}));
 const mismatch=makeM138StaffOidcAttemptStore({rest:async()=>json({...record,bindingDigest:'d'.repeat(64)})});
 await assert.rejects(()=>mismatch.consumeOnce(record),/M138_OIDC_ATTEMPT_STORE_INVALID_RESPONSE/);
});
test('M-138 actual route uses new stores only, verified subject is bound to issue, defaults remain off',async()=>{
 const route=read('../server/api/_lib/staffOidcPreviewRoutes.js'),session=read('../server/api/_lib/staffIndividualSession.js');
 assert.match(route,/makeM138StaffSessionStore\(\{rest\}\)/);assert.match(route,/makeM138StaffOidcAttemptStore\(\{rest\}\)/);
 assert.match(route,/rpc\/m138_lookup_staff/);assert.doesNotMatch(route,/rpc\/m117_lookup|makeStaffSessionStore\(|makeStaffOidcAttemptStore\(/);
 assert.match(session,/store\.issue\(digest\(token\),approved\.staffId,approved\.providerSubject,approved\.role\)/);
 const req={method:'GET',url:'/api/admin/staff-oidc/start',headers:{}};
 for(const fn of [startPreviewStaffOidc,callbackPreviewStaffOidc]){
  let calls=0;const res={setHeader(){},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};
  await fn(req,res,{env:{},rest:async()=>{calls++;throw Error('unexpected');}});
  assert.equal(res.code,503);assert.equal(calls,0);
 }
});
test('M-138 candidate SQL has restricted owner, private attempt schema, subject rebind epoch and no legacy grants',()=>{
 const sql=read('./fixtures/m138-private-oidc-session-lifecycle.sql');
 assert.match(sql,/nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit/);
 assert.match(sql,/alter table public\.m045_oidc_attempts set schema m138_auth_private/);
 assert.match(sql,/revoke all on table public\.m045_oidc_attempts from public,anon,authenticated,service_role/);
 assert.match(sql,/s\.provider_subject=p_provider_subject and s\.active/);
 assert.match(sql,/new\.provider_subject is distinct from old\.provider_subject/);
 assert.match(sql,/for share of t,s/);assert.match(sql,/with check\(false\)/);
 assert.doesNotMatch(sql,/m138_test_|pg_sleep|p_hold_ms|grant execute on function public\.m047_/i);
 assert.match(sql,/M138_RAW_COLUMN_GRANT/);assert.match(sql,/M138_OWNER_BOUNDARY/);
});
test('M-138 runner executes historical negative controls before private lifecycle; all release gates remain blocked',()=>{
 const runner=read('../scripts/m077-local-postgrest-smoke.ps1'),plan=JSON.parse(read('./fixtures/m137-migration-privilege-review.json'));
 assert.ok(runner.indexOf('M-137 PASS:')<runner.indexOf('M-138 PASS:'));
 assert.match(runner,/m138-private-auth-postgrest\.test\.mjs/);
 assert.match(read('./m138-private-auth-postgrest.test.mjs'),/M138_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
 assert.equal(plan.inventory.find(x=>x.path.endsWith('m138-auth-test-controls.sql')).classification,'historical_or_test_only');
 assert.equal(plan.productionReady,false);assert.equal(plan.activateWriters,false);
 assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
 assert.equal(JSON.parse(read('./fixtures/m090-archive-security-release-gates.json')).productionReady,false);
});
