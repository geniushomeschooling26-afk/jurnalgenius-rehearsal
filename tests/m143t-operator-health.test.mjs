import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {executeOperatorHealthM143,validOperatorHealth} from '../server/api/_lib/operatorHealthM143.js';
import {staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {resolveApiRoute} from '../server/api/router.js';
import {env,req,response,token,health} from './m143t-operator-harness.mjs';
async function run(q,d,e=env){const r=response(),calls=[];await executeOperatorHealthM143(q,r,{env:e,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);return true;},rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});return {status:200,ok:true,json:async()=>d};}});return {r,calls};}
test('E3C4B exact authenticated bootstrap and aggregate scoped RPC',async()=>{
 const q=req(token,true),b=await run(q,{success:true});assert.equal(b.r.statusCode,200);assert.match(b.r.body.csrfToken,/^[A-Za-z0-9_-]{43}$/);assert.deepEqual(b.calls,[{path:'rpc/m143_operator_health',p:{p_digest:staffSessionDigestFromRequest(q),p_action:'bootstrap'}}]);
 const p=req(),x=await run(p,{success:true,health});assert.equal(x.r.statusCode,200);assert.deepEqual(x.r.body,{success:true,health});assert.deepEqual(x.calls,[{path:'rpc/m143_operator_health',p:{p_digest:staffSessionDigestFromRequest(p),p_action:'health'}}]);assert.equal(x.r.getHeader('Cache-Control'),'no-store, private');
 assert.equal((await run(p,null)).r.statusCode,403);assert.equal((await run(q,null)).r.statusCode,403);
 assert.ok(resolveApiRoute('admin/operator-health'));assert.ok(resolveApiRoute('admin/operator-health/bootstrap'));
});
test('E3C4B strict provenance, exact body, CSRF, default OFF before RPC',async()=>{
 const no=req();delete no.headers['x-jg-operator-health-csrf'];const cross=req();cross.headers.origin='https://other.example';const query=req();query.query={staffId:'forged'};const legacy=req();legacy.headers.cookie='admin_session=legacy';
 for(const [q,e] of [[req(null),env],[no,env],[cross,env],[query,env],[legacy,env],[req(token,false,{action:'health',staffId:'forged'}),env],[req(),{}],[req(),{...env,VERCEL_ENV:'production'}]]){
  const x=await run(q,{success:true,health},e);assert.ok(x.r.statusCode>=400);assert.equal(x.calls.length,0);
 }
});
test('E3C4B DTO exact fields, counts, allocation and status precedence',async()=>{
 assert.equal(validOperatorHealth(health),true);
 const configured={...health,deliveryEnabled:true,destinationConfigured:true,activeWorkers:1,usedSlots:1,remainingSlots:499,reservedSlots:1,status:'idle'};
 assert.equal(validOperatorHealth(configured),true);
 for(const h of [{...health,token:'x'},{...health,status:'idle'},{...health,sourceJournals:1},{...health,expiredCurrentLeases:1},{...health,usedSlots:0},{...configured,allocationConsistent:false},{...configured,remainingSlots:1},{...health,activeWorkers:-1},{...health,sourceJournals:1,pendingCurrent:1,claimableCurrent:2}]){
  assert.equal(validOperatorHealth(h),false);assert.equal((await run(req(),{success:true,health:h})).r.statusCode,503);
 }
});
test('E3C4B atomic grant lock and exact pack wiring',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),s=read('db/rehearsal/m143/012-operator-health-facade.sql'),r=read('scripts/m143-clean-rehearsal.sh');
 assert.match(s,/t\.auth_epoch=s\.m047_auth_epoch for share of t,s/);assert.match(s,/staff_id=actor and enabled for share/);assert.match(s,/h:=m143_sheet_private\.operator_health\(\);\s*if expiry<=clock_timestamp\(\)/);
 assert.doesNotMatch(s,/insert into|payload_text|lease_token|spreadsheet_id/i);assert.equal((r.match(/"\$pack_l"/g)||[]).length,3);assert.equal((r.match(/m143t-operator-catalog\.sql/g)||[]).length,2);
 assert.match(r,/m143t-operator-runtime\.sql/);assert.match(r,/m143t-operator-postgrest\.test\.mjs/);
});

test('E3C4B fixture identities isolated, real issuer checked, nonvacuous auditor and exact TTL',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),s=read('tests/m143t-operator-runtime.sql'),seed=read('tests/m143t-operator-seed.mjs'),h=read('tests/m143t-operator-harness.mjs');
 assert.match(s,/a uuid:=gen_random_uuid\(\); auditor uuid:=gen_random_uuid\(\)/);
 assert.doesNotMatch(s,/47000000-0000-4000-8000-/);
 assert.match(s,/m138_issue_staff_session\(d,a,sub,'academic_admin'\) is distinct from true/);
 assert.match(s,/m138_issue_staff_session\(ad,auditor,asub,'academic_auditor'\) is distinct from false/);
 assert.match(s,/insert into public\.m047_staff_sessions\(session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at\)/);
 assert.match(s,/M143T_AUDITOR_FIXTURE/);
 assert.match(s,/created_at=expired_created,expires_at=expired_created\+interval '1 hour'/);
 assert.match(s,/created_at=issued,expires_at=issued\+interval '1 hour'/);
 assert.match(s,/M143T_RESTORED_SESSION/);assert.match(s,/rollback;/);
 assert.match(seed,/id=randomUUID\(\)/);assert.match(seed,/import \{token,other\} from/);assert.match(seed,/M143T_TRANSPORT_ISSUE/);assert.doesNotMatch(seed,/on conflict|47000000-0000-4000-8000-/i);
 assert.match(h,/jurnalgenius:m143t:operator-fixture:/);assert.doesNotMatch(h,/Buffer\.alloc/);
});
