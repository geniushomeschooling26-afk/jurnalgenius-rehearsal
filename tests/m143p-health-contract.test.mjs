import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('E3C1 aggregate-only health: exact source revision, restricted owner, no raw sensitive column grant',()=>{
 const s=read('db/rehearsal/m143/010-sheet-operator-health.sql');
 assert.match(s,/nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls/);
 assert.match(s,/o\.source_revision=j\.sheet_sync_revision/);
 assert.match(s,/security definer set search_path=pg_catalog,pg_temp/);
 assert.match(s,/security invoker set search_path=pg_catalog,pg_temp/);
 assert.doesNotMatch(s,/payload_text|lease_token|spreadsheet_id|student_id|\b(?:insert into|update|delete from)\b/i);
 assert.match(s,/revoke all on function public\.m143_sheet_operator_health\(\),m143_sheet_private\.operator_health\(\) from public,anon,authenticated,service_role/);
});
test('E3C1 disposable runner installs probe in all paths and verifies catalog, runtime, HTTP and rollback',()=>{
 const r=read('scripts/m143-clean-rehearsal.sh');assert.equal((r.match(/"\$pack_j"/g)||[]).length,3);assert.equal((r.match(/m143p-clean-catalog\.sql/g)||[]).length,2);
 for(const f of ['m143p-health-runtime.sql','m143p-health-postgrest.test.mjs','m143_sheet_health_owner'])assert.ok(r.includes(f));
 const m=JSON.parse(read('db/rehearsal/m143/manifest.json'));assert.ok(m.pack.some(p=>p.path.endsWith('010-sheet-operator-health.sql')));for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment'])assert.equal(m[k],false);
});

test('E3C1 global private-sheet catalog inventory accounts for all four exact functions and rejects unreviewed overloads',()=>{
 const c=read('tests/m143n-clean-catalog.sql');
 const expected=[
  ['enqueue_journal()','m143_sheet_enqueue_owner',false],
  ['worker_access(text,text,uuid,uuid,uuid,integer,text,uuid,text)','m143_sheet_worker_owner',true],
  ['reserve_destination(text,uuid,uuid,uuid,integer,text)','m143_sheet_worker_owner',true],
  ['operator_health()','m143_sheet_health_owner',true]
 ];
 const inventory=[...c.matchAll(/when 'm143_sheet_private\.([^']+)'::regprocedure then expected_owner:='([^']+)';expected_execute:=(true|false);/g)].map(m=>[m[1],m[2],m[3]==='true']);
 assert.deepEqual(inventory,expected);
 const pack=['008-sheet-outbox.sql','009-sheet-destination.sql','010-sheet-operator-health.sql'].map(p=>read('db/rehearsal/m143/'+p)).join('\n');
 const declared=[...pack.matchAll(/create function m143_sheet_private\.([a-z_]+)\(/g)].map(m=>m[1]).sort();
 assert.deepEqual(declared,expected.map(([signature])=>signature.split('(')[0]).sort());
 assert.match(c,/case f\.oid/);assert.match(c,/else raise exception 'M143N_UNREVIEWED_FUNCTION/);
 assert.match(c,/f\.rolname<>expected_owner/);assert.match(c,/is distinct from expected_execute/);
 for(const role of ['anon','authenticated'])assert.ok(c.includes("has_function_privilege('"+role+"',f.oid,'EXECUTE')"));
 assert.match(c,/pg_has_role\('service_role',f\.rolname,'MEMBER'\)/);
 assert.match(c,/has_schema_privilege\(f\.rolname,'m143_sheet_private','CREATE'\)/);
});
