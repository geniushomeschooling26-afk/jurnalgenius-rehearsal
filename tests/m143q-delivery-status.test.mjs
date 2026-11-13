import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {executeTeacherJournalM143,teacherJournalDigest} from '../server/api/_lib/teacherJournalM143.js';
import {env,req,response,syntheticCookie} from './m143g-teacher-harness.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),id='60000000-0000-4000-8000-000000001437',body={action:'deliveryStatus',journalId:id};
const dto={success:true,journalId:id,sourceRevision:2,latestAcknowledgedRevision:1,state:'pending'};
async function run(q,reply,e=env){const r=response(),calls=[];await executeTeacherJournalM143(q,r,{env:e,limiter:async(_q,_r,o)=>{assert.equal(o.failClosed,true);return true;},rest:async(path,o)=>{calls.push({path,p:JSON.parse(o.body)});return {status:200,ok:true,json:async()=>reply};}});return {r,calls};}
test('E3C2 scoped transport exact session-derived RPC and stale acknowledgement distinction',async()=>{
 const {r,calls}=await run(req(body),dto);assert.equal(r.statusCode,200);assert.deepEqual(r.body,dto);assert.deepEqual(calls,[{path:'rpc/m143_teacher_delivery_status',p:{p_digest:teacherJournalDigest(req(body)),p_journal:id}}]);
 for(const state of ['missing','retry','leased','lease_expired'])assert.equal((await run(req(body),{...dto,state})).r.statusCode,200);
 assert.equal((await run(req(body),{...dto,state:'acknowledged',latestAcknowledgedRevision:2})).r.statusCode,200);
 assert.equal((await run(req(body),null)).r.statusCode,403);
});
test('E3C2 strict DTO, forged input and provenance fail closed without fallback',async()=>{
 for(const bad of [{...dto,state:'acknowledged'},{...dto,latestAcknowledgedRevision:2},{...dto,latestAcknowledgedRevision:3},{...dto,sourceRevision:-1},{...dto,journalId:'60000000-0000-4000-8000-000000001438'},{...dto,payload:'secret'},{...dto,state:'synced'},{...dto,latestAcknowledgedRevision:'1'}]){const {r,calls}=await run(req(body),bad);assert.equal(r.statusCode,503);assert.equal(calls.length,1);}
 const q=req(body);delete q.headers['x-jg-teacher-csrf'];
 for(const [request,e] of [[q,env],[req({...body,teacherId:id}),env],[req(body,null),env],[req(body,syntheticCookie),{}]]){const {r,calls}=await run(request,dto,e);assert.ok(r.statusCode>=400);assert.equal(calls.length,0);}
});
test('E3C2 private source revision join, explicit status UI and all rehearsal paths',()=>{
 const s=read('db/rehearsal/m143/011-teacher-delivery-status.sql');assert.match(s,/c\.source_revision=j\.sheet_sync_revision/);assert.match(s,/where j\.id=p_journal and j\.teacher_id=actor/);assert.match(s,/revoked_at is null and expires_at>clock_timestamp\(\) for share/);assert.match(s,/m140_counselor_epoch=epoch/);assert.match(s,/if expiry<=clock_timestamp\(\) then return null/);assert.doesNotMatch(s,/payload_text|lease_token|student_id|sheet_sync_status|\b(?:insert into|delete from)\b/i);
 const ui=read('src/features/clean/TeacherJournalPreview.jsx');assert.match(ui,/action:'deliveryStatus'/);assert.match(ui,/Snapshot saat diperiksa; bukan verifikasi Sheets langsung/);assert.match(ui,/setDelivery\(null\)/);assert.doesNotMatch(ui,/sheet_sync_status|localStorage|sessionStorage/);
 const r=read('scripts/m143-clean-rehearsal.sh');assert.equal((r.match(/"\$pack_k"/g)||[]).length,3);assert.equal((r.match(/m143q-clean-catalog\.sql/g)||[]).length,2);assert.match(r,/m143q-delivery-status-runtime\.sql/);
});

test('E3C2 catalog read-only inspection and lock-taking default-denial RPC use separate rollback transactions',()=>{
 const c=read('tests/m143q-clean-catalog.sql');
 assert.match(c,/^begin read only;/);
 const [inspection,invocation]=c.split(/begin read write;/i);
 assert.ok(invocation);
 assert.match(inspection,/end;\$check\$;\s*rollback;/);
 assert.doesNotMatch(inspection,/if public\.m143_teacher_delivery_status\(/);
 assert.match(invocation,/set local role service_role;/);
 assert.match(invocation,/if public\.m143_teacher_delivery_status\(repeat\('0',64\),gen_random_uuid\(\)\) is not null then raise exception 'M143Q_DEFAULT'/);
 assert.match(invocation,/end;\$deny\$;\s*rollback;/);
 assert.doesNotMatch(c,/\bcommit\s*;/i);
});

test('M143 CI push paths include every current and future lettered milestone test',()=>{
 const workflow=read('.github/workflows/m126-disposable-verification.yml');
 const push=workflow.slice(workflow.indexOf('  push:'),workflow.indexOf('  workflow_dispatch:'));
 assert.match(push,/branches:\s*\n\s*- feat\/counselor-report-foundation/);
 assert.match(push,/^\s*- 'tests\/m143\*'\s*$/m);
 assert.doesNotMatch(push,/^\s*- tests\/m143[a-z]?-\*\s*$/m);
 for(const name of ['m143-clean-pack.test.mjs','m143p-health-contract.test.mjs','m143q-clean-catalog.sql','m143q-delivery-status.test.mjs','m143r-future-export.test.mjs']){
  assert.match('tests/'+name,/^tests\/m143[^/]*$/);
 }
});
