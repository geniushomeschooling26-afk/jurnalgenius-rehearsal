// M-109 fail-closed role epoch and audit rollback — source-only checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m109-master-role-epoch-races.sql');
const http=read('./m109-master-role-epoch-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const pkg=JSON.parse(read('../package.json'));
const docs=read('../docs/counselor-reports/m109-master-role-epoch-races.md');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const teacherRoute=read('../server/api/_lib/adminTeachers.js');
const subjectRoute=read('../server/api/_lib/adminSubjects.js');

test('M-109 synthetic role controls require exact fixtures after M-108',()=>{
  assert.match(sql,/M-109 DOCKER-ONLY/);
  assert.match(sql,/NEVER DEPLOY to school Supabase/);
  assert.match(sql,/M109_REQUIRES_M108_REVOKED_SESSION/);
  assert.match(sql,/M109_REQUIRES_M108_SUBJECT_REVOKED/);
  assert.match(sql,/insert into public.m047_staff_sessions/);
  assert.match(sql,/repeat\('6',64\),interval '-3 hours'/);
  assert.match(sql,/create function public.m109_set_test_staff_role/);
  assert.match(sql,/create function public.m109_issue_test_admin_session/);
  assert.match(sql,/repeat\('7',64\)/);
  assert.match(sql,/repeat\('5',64\)/);
  assert.match(sql,/INVALID_ROLE_TRANSITION/);
  assert.match(sql,/M109_SERVICE_MASTER_EPOCH_UNGUARDED/);
  assert.match(sql,/M109_PUBLIC_POSTGRES_MASTER_WRITER_RESTORED/);
  assert.equal((sql.match(/^commit;$/gm)||[]).length,1);
  assert.ok(sql.trimEnd().endsWith("notify pgrst,'reload schema';"));
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
});

test('M-109 HTTP ensures revocation waits while audit rollback precedes role change',()=>{
  assert.match(http,/M109_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M109_STAFF_ROW_LOCK_NOT_OBSERVED/);
  assert.match(http,/writer_completed_before_observation/);
  assert.match(http,/poll_timeout probes=/);
  assert.match(http,/if\(x\.body===true\)return;/);
  assert.match(http,/Date\.now\(\)-start<15000/);
  assert.match(http,/M109_ROLE_DOWNGRADE_BYPASSED_STAFF_LOCK/);
  assert.match(http,/M109_AUDIT_FAILURE_DOWNGRADE_BYPASSED_STAFF_LOCK/);
  assert.match(http,/M109_EXPECTED_AUDIT_COLLISION/);
  assert.match(http,/M109_ROLLBACK_LEFT_GLOBAL_EPOCH/);
  assert.match(http,/STAFF_MASTER_DENIED/);
  assert.match(http,/M109_ANONYMOUS_CONTROL_ACCESS/);
  assert.match(sql,/m047_auth_epoch/);
  assert.match(sql,/create function public.m109_staff_role_epoch\(\)[\s\S]*?security definer/); 
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
});

test('M-109 rejects old, expired and restored-but-stale sessions, renewing a fresh session only',()=>{
  for(const token of [
    "OLD='9'.repeat(64)","EXPIRED='6'.repeat(64)",
    "FRESH='8'.repeat(64)","RESTORED='7'.repeat(64)","FINAL='5'.repeat(64)"
  ])assert.ok(http.includes(token),'M109_MISSING_AUTH_CASE '+token);
  assert.match(http,/m109-expired-after-restore/);
  assert.match(http,/m109-demoted-denied/);
  assert.match(http,/m109-restored-stale-denied/);
  assert.match(http,/m109-renewed-final/);
  assert.match(sql,/and s.active and s.role='academic_admin'/);
  assert.match(docs,/monotonik/);
  assert.match(docs,/Docker sementara/);
});

test('M-109 runner appends only after M-108; ten writers and fourteen release gates remain false',()=>{
  const prior=runner.indexOf("Write-Host 'M-108 PASS:");
  const install=runner.indexOf('tests/fixtures/m109-master-role-epoch-races.sql',prior);
  const run=runner.indexOf('tests/m109-master-role-epoch-postgrest.test.mjs',prior);
  assert.ok(prior>=0&&install>prior&&run>install);
  assert.ok(pkg.scripts['qa:offline'].includes(
    'tests/m109-master-role-epoch-contract.test.mjs'));
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/M-109 PASS: master role-epoch revocation/);
  assert.doesNotMatch(teacherRoute,/m109_set_test_staff_role|m108_guarded_master_write/);
  assert.doesNotMatch(subjectRoute,/m109_set_test_staff_role|m108_guarded_master_write/);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  assert.ok(gates.surfaceGates.every(g=>g.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.match(docs,/Production tetap BLOCKED/);
  assert.match(docs,/113\/113/);
  assert.match(docs,/88\/88/);
});
