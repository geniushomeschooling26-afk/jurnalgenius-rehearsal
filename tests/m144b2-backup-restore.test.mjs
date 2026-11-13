import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {execFileSync} from 'node:child_process';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const c=JSON.parse(read('db/rehearsal/m144/backup-restore.json')),p=JSON.parse(read('db/rehearsal/m144/preflight.json')),r=read('scripts/m144b2-backup-restore.sh'),sql=read('tests/m144b2-backup-catalog.sql'),w=read('.github/workflows/m126-disposable-verification.yml');
test('M144B2 exact immutable source fingerprints and all hosted flags closed',()=>{
 assert.deepEqual(c.pack,p.candidate.pack);assert.equal(c.baseline.length,14);assert.equal(c.pack.length,13);
 for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment','hostedProof'])assert.equal(c[k],false);
 assert.ok(Object.values(c.approvals).every(x=>x===null));
 assert.match(execFileSync(process.execPath,['scripts/m144b2-backup-restore.mjs','--check'],{encoding:'utf8'}),/preamble fingerprint PASS/);
});
test('M144B2 generated synthetic history exact mapping and archive digest',()=>{
 const seed=execFileSync(process.execPath,['scripts/m144b2-backup-restore.mjs','--emit-history'],{encoding:'utf8'});
 assert.equal((seed.match(/insert into supabase_migrations.schema_migrations/g)||[]).length,14);
 for(const b of c.baseline)assert.ok(seed.includes("'"+b.version+"'"));
 assert.match(seed,/update public\.student_report_draft_archives set snapshot_hash='[a-f0-9]{64}'/);
});
test('M144B2 isolated custom archive, checksum gate and independent full restore',()=>{
 execFileSync('bash',['-n','scripts/m144b2-backup-restore.sh']);
 assert.match(r,/--network none/);assert.match(r,/postgres:17\|none\|true\|0/);assert.match(r,/SUPABASE_URL/);assert.match(r,/sha256sum --check --status/);assert.match(r,/pg_dump -U postgres -d postgres --format=custom/);assert.match(r,/pg_restore -U postgres -d postgres --no-password --exit-on-error --single-transaction/);
 assert.doesNotMatch(r,/--no-owner|--no-acl|--clean\b|--disable-triggers/);
 assert.match(r,/M144B2_CORRUPT_BACKUP_ACCEPTED/);assert.match(r,/start verify; verification=/);assert.match(r,/start recover; recovery=/);assert.match(r,/revoke supabase_admin from postgres/);
});
test('M144B2 exact schema catalog and historical row hashes, commit failure recovery',()=>{
 for(const k of ['pg_get_constraintdef','pg_get_functiondef','has_any_column_privilege','has_function_privilege','pg_default_acl','pg_auth_members','pg_policies','relrowsecurity'])assert.ok(sql.includes(k));
 assert.match(r,/cmp "\$tmp\/source.schema"/);assert.match(r,/cmp "\$tmp\/source.catalog"/);assert.match(r,/cmp "\$tmp\/source.data"/);assert.match(r,/jsonb_agg\(\$projection order by/);assert.match(r,/M144B2_INJECTED_POST_COMMIT_FAILURE/);
 assert.ok(r.indexOf('--single-transaction -f -')<r.indexOf('M144B2_INJECTED_POST_COMMIT_FAILURE'));
 assert.match(r,/legacy-node-v1/);assert.match(r,/m144b1-pg17-catalog.sql/);assert.match(r,/m143s-residual-privilege-catalog.sql/);
});
test('M144B2 dedicated recovery job preserves both full regression profiles',()=>{
 assert.match(w,/backup-restore-rehearsal:/);assert.match(w,/bash scripts\/m144b2-backup-restore.sh/);assert.match(w,/profile: \[pg16, pg17\]/);
 assert.match(w,/JG_M143_FULLSTACK_BROWSER=1 bash scripts\/m143-clean-rehearsal.sh/);
 assert.match(read('package.json'),/tests\/m144b2-backup-restore.test.mjs/);
});
