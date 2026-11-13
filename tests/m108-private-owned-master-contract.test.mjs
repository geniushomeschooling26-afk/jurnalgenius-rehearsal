// M-108 static safety contract: Docker-only least privilege + revoke races.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m108-private-owned-master-writer.sql');
const http=read('./m108-private-owned-master-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const pkg=JSON.parse(read('../package.json'));
const docs=read('../docs/counselor-reports/m108-private-master-owner-revocation.md');
const m107=read('./fixtures/m107-scoped-master-writer-cutover.sql');
const gate=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const masterTeacher=read('../server/api/_lib/adminTeachers.js');
const masterSubject=read('../server/api/_lib/adminSubjects.js');

test('M-108 moves only tested master writer into private least-privilege owner',()=>{
  assert.match(sql,/M-108 DOCKER-ONLY/);
  assert.match(sql,/NEVER install in Supabase school/);
  assert.match(sql,/nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls/i);
  assert.match(sql,/alter function public.m107_guarded_master_write/);
  assert.match(sql,/set schema m108_master_private/);
  assert.match(sql,/owner to m108_master_owner/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/revoke all on schema m108_master_private/);
  assert.match(sql,/M108_PUBLIC_POSTGRES_DEFINER_REMAINS/);
  assert.match(sql,/M108_OWNER_OVERPRIVILEGED/);
  assert.match(sql,/M108_SERVICE_EPOCH_WRITE_RESTORED/);
  assert.equal((sql.match(/^commit;$/gm)||[]).length,1);
  assert.ok(sql.trimEnd().endsWith("notify pgrst,'reload schema';"));
  assert.match(m107,/postgres-owned SECURITY DEFINER is TEST-ONLY/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
});

test('M-108 source privileges are narrow with explicit RLS and immutable audit',()=>{
  assert.match(sql,/grant update\(revision\) on public.m082_master_epoch/);
  assert.match(sql,/grant insert\(request_id,actor_id,resource,operation,master_id,/);
  assert.match(sql,/for insert to m108_master_owner with check\(true\)/);
  assert.match(sql,/m108_session_lock_only/);
  assert.match(sql,/m108_staff_lock_only/);
  assert.match(sql,/m108_grant_lock_only/);
  assert.match(sql,/using\(true\) with check\(false\)/);
  assert.doesNotMatch(sql,/grant .*delete.* to m108_master_owner/i);
  assert.doesNotMatch(sql,/grant .* on public.students.* to m108_master_owner/i);
  assert.doesNotMatch(sql,/grant .* on public.student_report_draft_archives.* to m108_master_owner/i);
  assert.match(sql,/canReadStudents/);
  assert.match(sql,/canInsertArchive/);
  assert.match(sql,/canDeleteTeacher/);
  assert.match(sql,/privateExposedToAnon/);
  assert.match(sql,/M108_OWNER_NOT_RESTRICTED/);
});

test('M-108 HTTP covers restricted writer, audit rollback, global grant and session revoke race',()=>{
  assert.match(http,/M108_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M108_PRIVILEGED_MASTER_BYPASS/);
  assert.match(http,/M108_SCHEMA_CACHE_NOT_READY/);
  assert.match(http,/M108_EXPECTED_DUPLICATE_AUDIT/);
  assert.match(http,/M108_FAILED_AUDIT_LEFT_EPOCH/);
  assert.match(http,/M108_GLOBAL_GRANT_REVOCATION_DID_NOT_WAIT/);
  assert.match(http,/M108_SESSION_REVOCATION_DID_NOT_WAIT/);
  assert.match(http,/STAFF_MASTER_DENIED/);
  assert.match(http,/m108_owner_proof/);
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
});

test('M-108 runs after M-107 and retains all production and active-route blocks',()=>{
  const prev=runner.indexOf("Write-Host 'M-107 PASS:");
  const sqlLoad=runner.indexOf('tests/fixtures/m108-private-owned-master-writer.sql',prev);
  const httpLoad=runner.indexOf('tests/m108-private-owned-master-postgrest.test.mjs',prev);
  assert.ok(prev>=0&&sqlLoad>prev&&httpLoad>sqlLoad);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/M-108 PASS: private non-superuser master owner/);
  assert.ok(pkg.scripts['qa:offline'].includes(
    'tests/m108-private-owned-master-contract.test.mjs'));
  for(const code of [masterTeacher,masterSubject])
    assert.doesNotMatch(code,/m108_guarded_master_write/);
  assert.equal(gate.productionReady,false);
  assert.equal(gate.activateWriters,false);
  assert.equal(gate.surfaceGates.length,10);
  assert.ok(gate.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.match(docs,/Production tetap BLOCKED/);
  assert.match(docs,/Docker sementara/);
  assert.match(docs,/109\/109/);
  assert.match(docs,/83\/83/);
});
