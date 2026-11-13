import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const m=JSON.parse(read('db/rehearsal/m143/manifest.json')),p=JSON.parse(read('db/rehearsal/m144/preflight.json')),c=JSON.parse(read('db/rehearsal/m144/pg17-portability.json'));
const runner=read('scripts/m143-clean-rehearsal.sh'),pre=read(c.preamble.path),fixture=read('tests/m144b1-pg17-platform.sql'),catalog=read('tests/m144b1-pg17-catalog.sql'),wf=read('.github/workflows/m126-disposable-verification.yml');
test('M144B1 original packs and baseline pinned; preamble fingerprint exact',()=>{
 assert.deepEqual(m.pack,p.candidate.pack);assert.equal(m.pack.length,13);assert.equal(c.originalCandidate,p.candidate.commit);
 const bytes=Buffer.from(pre);assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),c.preamble.gitBlob);
 for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment'])assert.equal(c[k],false);
 assert.equal(c.status,'candidate_only_blocked');assert.ok(Object.values(c.approvals).every(x=>x===null));
});
test('M144B1 guarded transaction-local setting; no persistent role config',()=>{
 assert.match(pre,/current_user <> 'postgres'/);assert.match(pre,/session_user <> 'postgres'/);assert.match(pre,/not rolsuper/);assert.match(pre,/createrole_self_grant'\) <> ''/);assert.match(pre,/set local createrole_self_grant = 'set,inherit';/);
 assert.doesNotMatch(pre,/^\s*(?:grant|alter role|alter database|create role|commit|begin;)\b/im);
});
test('M144B1 non-superuser fixture, broad platform defaults, exact original failure and rollback probe',()=>{
 assert.match(fixture,/create role postgres login nosuperuser createdb createrole bypassrls inherit/);
 assert.match(fixture,/alter default privileges for role postgres in schema public grant all on tables/);
 assert.match(runner,/postgres:17/);assert.match(runner,/m144_fixture_root/);assert.match(runner,/M144B1_EXPECTED_UNMODIFIED_FAILURE/);
 assert.match(runner,/must be able to SET ROLE\|permission denied to set role/);
 assert.match(runner,/unmodified original pack role-switch failure and rollback PASS/);
 assert.match(runner,/current_setting\('createrole_self_grant'\)=''/);
});
test('M144B1 exact restricted owner inventory, no app membership and three transaction preambles',()=>{
 const owners=[...m.pack.map(x=>read(x.path)).join('\n').matchAll(/^create role (m\d+_[a-z_]+)\b/gm)].map(x=>x[1]).sort();
 const listed=[...catalog.match(/owners text\[\]:=array\[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(x=>x[1]).sort();
 assert.equal(owners.length,18);assert.deepEqual(listed,owners);
 assert.match(catalog,/pg_has_role\(r,o,'SET'\)/);assert.match(catalog,/M144B1_UNEXPECTED_MEMBERSHIP/);assert.match(catalog,/M144B1_PUBLIC_DEFAULT_ACL/);
 assert.equal((runner.match(/migration_preamble; cat "\$pack"/g)||[]).length,3);
 assert.match(runner,/M143_INJECTED_LATE_FAILURE/);assert.match(runner,/pg17_catalog/);
});
test('M144B1 independent full PG16 and PG17 regression matrix',()=>{
 assert.match(wf,/profile: \[pg16, pg17\]/);assert.match(wf,/fail-fast: false/);assert.match(wf,/JG_M144_PG17:/);assert.match(wf,/JG_M143_FULLSTACK_BROWSER=1 bash scripts\/m143-clean-rehearsal.sh/);
 assert.match(runner,/m143j-concurrency.mjs/);assert.match(runner,/m143o-sheet-postgrest.test.mjs/);
});

test('M144B1 concurrency guard pins exact requested image, actual server version and PG17 non-superuser context',()=>{
 const concurrency=read('tests/m143j-concurrency.mjs');
 assert.match(concurrency,/const dbProfile=process\.env\.JG_M144_PG17\?\?'0'/);
 assert.match(concurrency,/dbProfile==='0'\|\|dbProfile==='1'/);
 assert.match(concurrency,/assert\.equal\(inspect\.Config\.Image,dbProfile==='1'\?'postgres:17':'postgres:16'\)/);
 assert.match(concurrency,/current_setting\('server_version_num'\)::int\/10000/);
 assert.match(concurrency,/not rolsuper and rolcreaterole and rolcreatedb and rolbypassrls/);
 for(const guard of ['AutoRemove','PortBindings','NetworkMode','Internal','JG_M143_CONCURRENCY_CONTAINER','SUPABASE_URL','PGPASSWORD'])assert.ok(concurrency.includes(guard));
 assert.match(concurrency,/pg_blocking_pids\(pid\)/);
 assert.match(concurrency,/finished before actual lock was observed/);
 assert.match(runner,/node --check tests\/m143j-concurrency\.mjs/);
 assert.ok(runner.indexOf('node --check tests/m143j-concurrency.mjs')<runner.indexOf('docker run -d'),'syntax check must precede Docker');
 assert.equal((concurrency.match(/^const profile=/gm)||[]).length,1);
 assert.equal((concurrency.match(/^const dbProfile=/gm)||[]).length,1);
});
