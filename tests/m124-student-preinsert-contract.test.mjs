// M-124 offline source contracts: student preinsert reservation is
// disposable ONLY, while active students routes and release stay blocked.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('M-124 preinsert reservation remains candidate-only; M-136 removes legacy pre-check/POST race',()=>{
  const live=read('../server/api/_lib/adminStudents.js');
  const sql=read('./fixtures/m124-student-create-preinsert-reservation.sql');
  const admin=read('../server/api/admin/students.js');
  assert.doesNotMatch(live,/assertNoDuplicate|method: 'POST'|method: 'PATCH'/);
  assert.match(live,/retiredStudentWriter/);
  assert.match(admin,/studentWriteBarrierAllows\(\)/);
  assert.match(admin,/executePreviewStaffStudentMutation\(req,res\)/);
  assert.doesNotMatch(admin,/createAdminStudent|m124_guarded_student_create/);
  assert.doesNotMatch(live,/m124_guarded_student_create/);
  assert.match(sql,/CI-ONLY/);
  assert.match(sql,/NEVER DEPLOY/);
});

test('M-124 scoped preinsert writer locks staff/grant/epoch and identity without table SHARE',()=>{
  const sql=read('./fixtures/m124-student-create-preinsert-reservation.sql');
  assert.match(sql,/create role m124_student_owner/);
  assert.match(sql,/nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls/);
  assert.match(sql,/set local role m124_student_owner/);
  assert.match(sql,/for share of t,s,g/);
  assert.match(sql,/where id=1 for share/);
  assert.match(sql,/pg_advisory_xact_lock\(v_key\)/);
  assert.match(sql,/category\|\|chr\(31\)\|\|p_code/);
  assert.match(sql,/create unique index m124_students_category_code_ci_uq/);
  assert.match(sql,/on public\.students\(category,lower\(code\)\)/);
  assert.match(sql,/insert into public\.m059_student_write_gates/);
  assert.match(sql,/insert into public\.m124_student_create_audits/);
  assert.match(sql,/M124_LEAST_PRIVILEGE_BOUNDARY_BROKEN/);
  assert.doesNotMatch(sql,/lock table\s+public\./i);
  assert.doesNotMatch(sql,/grant\s+insert\s+on\s+public\.students\s+to\s+service_role/i);
  assert.doesNotMatch(sql,/insert into public\.m107_master_global_grants/);
});

test('M-124 HTTP race tests run after M-123, before M-122 and use internal Docker only',()=>{
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  const tests=read('./m124-student-preinsert-postgrest.test.mjs');
  const a=runner.indexOf("  # M-123: fulfill"),b=runner.indexOf("  # M-124: pre-insert");
  const c=runner.indexOf("  # M-111 already restored");
  assert.ok(a>=0&&b>a&&c>b);
  assert.ok(runner.indexOf("  # M-124: pre-insert")>
    runner.indexOf("M-097 PASS:"));
  assert.match(runner,/m124-student-create-preinsert-reservation\.sql/);
  assert.match(runner,/m124-student-preinsert-postgrest\.test\.mjs/);
  assert.match(runner,/--internal \$network/);
  assert.match(runner,/M-077 cleanup: temporary containers and network removed/);
  assert.equal((tests.match(/^test\('/gm)||[]).length,6);
  assert.match(tests,/M124_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(tests,/M124_DUPLICATE_BYPASSED_RESERVATION/);
  assert.match(tests,/M124_UNRELATED_CODE_WRITER_WAS_GLOBAL_LOCKED/);
  assert.match(tests,/m124_student_create_audits/);
  assert.match(tests,/STUDENT_DUPLICATE/);
  assert.match(tests,/m121_master_bootstrap_for_staff/);
});

test('M-124 keeps writer, archive, Preview and report release restrictions unchanged',()=>{
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  const gate=writer.surfaceGates.find(x=>x.id==='student_master');
  assert.ok(gate);
  assert.equal(gate.productionApproved,false);
  assert.equal(gate.coordinatedOnLiveEndpoints,false);
  assert.equal(gate.noDirectWriteBypassProven,false);
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m124-student-preinsert-contract.test.mjs'));
  assert.match(read('../docs/counselor-reports/m124-student-preinsert-reservation.md'),
    /Production tetap BLOCKED/);
});
