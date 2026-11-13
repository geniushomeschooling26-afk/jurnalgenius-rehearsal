// M-097: fail-closed offline guard, no deployed grants or endpoint mutation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('./fixtures/m097-student-full-dml-privilege-cutover.sql');
const m096=read('./fixtures/m096-student-writer-privilege-cutover.sql');
const http=read('./m097-student-full-dml-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const original=read('../supabase/migrations/20260810000100_core_schema.sql');
const manifest=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-097 effective student INSERT/UPDATE/DELETE denied but SELECT stays granted in Docker only',()=>{
  assert.match(sql,/M-097 CI-ONLY/);
  assert.match(sql,/NEVER APPLY TO SCHOOL SUPABASE/);
  assert.match(original,/grant select, insert, update, delete on table public.teachers, public.subjects,/i);
  assert.match(m096,/revoke update on table public\.students from service_role;/i);
  assert.match(sql,/revoke insert,delete on table public\.students from service_role;/i);
  for(const privilege of ['INSERT','UPDATE','DELETE']){
    assert.ok(sql.includes("'public.students','"+privilege+"'"),
      'M097_MISSING_EFFECTIVE_PRIVILEGE_CHECK_'+privilege);
  }
  assert.ok(sql.includes("'public.students','SELECT'"));
  assert.match(sql,/M097_DIRECT_STUDENT_DML_STILL_GRANTED/);
  assert.match(sql,/M097_STUDENT_SELECT_UNEXPECTEDLY_REVOKED/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.doesNotMatch(sql,/grant\s+.+\s+on\s+public\.students\s+to\s+anon/i);
});

test('M-097 HTTP denies direct POST/PATCH/DELETE and preserves guarded M-096 audit rollback',()=>{
  assert.match(http,/M097_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.ok(http.includes("'M097_DIRECT_'+method+'_ALLOWED"));
  assert.match(http,/M097_EXPECTED_POSTGRES_INSUFFICIENT_PRIVILEGE/);
  assert.match(http,/\['PATCH','students\?id=eq\.'/);
  assert.match(http,/\['POST','students'/);
  assert.match(http,/\['DELETE','students\?id=eq\.'/);
  assert.match(http,/M097_REQUIRES_SUCCESSFUL_M096_WRITER/);
  assert.match(http,/M096_DML_ALLOWED/);
  assert.match(http,/M096_DML_ROLLBACK/);
  // The surviving security-definer RPC accepts M096_ followed by letters/_.
  assert.match(m096,/\^M096_\[A-Z_\]\+\$/);
  assert.match(http,/m096_guarded_student_rename/);
  assert.match(http,/M097_EXPECTED_AUDIT_UNIQUE_23505/);
  assert.match(http,/M097_AUDIT_FAILURE_LEFT_STUDENT_UPDATE/);
  assert.match(http,/M097_AUDIT_FAILURE_LEFT_GATE_REVISION/);
  assert.match(http,/M097_ANONYMOUS_STUDENT_READ_ALLOWED/);
  assert.equal((http.match(/^test\('/gm)||[]).length,3);
});

test('M-097 is only a final disposable Docker proof; other writer gates stay false',()=>{
  const sqlPath='tests/fixtures/m097-student-full-dml-privilege-cutover.sql';
  const httpPath='tests/m097-student-full-dml-postgrest.test.mjs';
  assert.ok(runner.indexOf('M-096 PASS:')<runner.indexOf(sqlPath));
  assert.ok(runner.indexOf(sqlPath)<runner.indexOf(httpPath));
  assert.match(runner,/\$m097Archives\.Trim\(\) -ne '13'/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--volume|--mount)\b/);
  assert.equal(manifest.productionReady,false);
  assert.equal(manifest.activateWriters,false);
  assert.equal(manifest.surfaceGates.length,10);
  assert.ok(manifest.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.ok(Object.values(release.releaseGates).every(x=>x===false));
  assert.doesNotMatch(read('../server/api/_lib/adminStudents.js'),
    /m097_|m096_guarded_student_rename/);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline'].includes(
    'tests/m097-student-full-dml-contract.test.mjs'));
  const notes=read('../docs/counselor-reports/m097-student-full-dml-cutover.md');
  assert.match(notes,/belum diuji oleh pemilik/i);
  assert.match(notes,/tidak aman untuk Production/i);
});
