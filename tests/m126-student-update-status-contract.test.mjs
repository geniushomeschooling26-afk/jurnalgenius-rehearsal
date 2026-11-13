// M-126 offline source contracts: full student UPDATE/STATUS is Docker-only.
// The real PostgREST proofs run in the disposable M-077 Docker runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('M-126 guarded SQL remains candidate-only; M-136 retires legacy direct UPDATE/STATUS',()=>{
  const live=read('../server/api/_lib/adminStudents.js');
  const preview=read('../server/api/_lib/staffStudentPreviewCutover.js');
  for(const entry of ['updateAdminStudent','setAdminStudentActive'])
    assert.match(live,new RegExp('export async function '+entry+'\\('));
  assert.doesNotMatch(live,/method: 'PATCH'|method: 'POST'/);
  assert.match(live,/retiredStudentWriter/);
  assert.match(preview,/STAFF_STUDENT_OPERATION_NOT_READY/);
  assert.match(preview,/rpc\/m125_student_create_with_row/);
  assert.doesNotMatch(preview,/rpc\/m126_guarded_student_mutate/);
  for(const path of ['../server/api/admin/students.js',
    '../server/api/admin/students/[id].js',
    '../server/api/admin/students/[id]/status.js']){
    const route=read(path);
    assert.match(route,/studentWriteBarrierAllows\(\)/);
    assert.doesNotMatch(route,/updateAdminStudent|setAdminStudentActive|m126_guarded_student_mutate/);
  }
});

test('M-126 restricted nonlogin writer coordinates staff, epoch, gate, old/new identity, CAS and audit',()=>{
  const sql=read('./fixtures/m126-student-update-status-transaction.sql');
  assert.match(sql,/NEVER DEPLOY TO SCHOOL SUPABASE/);
  assert.match(sql,/set local role m124_student_owner/);
  assert.match(sql,/for share of t,s,g/);
  assert.match(sql,/where id=1 for share/);
  assert.match(sql,/for update/);
  assert.match(sql,/m059_student_write_gates where student_id=p_student_id for update/);
  assert.match(sql,/if v_revision<>p_expected_revision/);
  assert.match(sql,/hashtextextended\(/);
  assert.match(sql,/least\(v_old_key,v_new_key\)/);
  assert.match(sql,/greatest\(v_old_key,v_new_key\)/);
  assert.match(sql,/STUDENT_DUPLICATE/);
  assert.match(sql,/STAFF_CATEGORY_DENIED/);
  assert.match(sql,/STAFF_SCOPE_DENIED/);
  assert.match(sql,/STALE_REVISION/);
  assert.match(sql,/m126_student_mutation_audits/);
  assert.match(sql,/before_state jsonb not null/);
  assert.match(sql,/after_state jsonb not null/);
  assert.match(sql,/studentRecord/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/M126_LEAST_PRIVILEGE_BROKEN/);
  assert.match(sql,/p_action is null/);
  assert.match(sql,/p_level is null/);
  assert.match(sql,/p_category is null/);
  assert.doesNotMatch(sql,/lock table\s+public\./i);
  assert.doesNotMatch(sql,/grant (?:update|insert|delete).*public\.students to service_role/i);
});

test('M-126 Docker integration follows M-125 and precedes M-122 revocation, tests are internal only',()=>{
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  const http=read('./m126-student-update-status-postgrest.test.mjs');
  assert.ok(runner.indexOf('M-125 PASS:')<runner.indexOf('  # M-126:'));
  assert.ok(runner.indexOf('  # M-126:')<
    runner.indexOf('  # M-111 already restored'));
  assert.match(runner,/m126-student-update-status-transaction\.sql/);
  assert.match(runner,/m126-student-update-status-postgrest\.test\.mjs/);
  assert.match(runner,/--internal \$network/);
  assert.match(runner,/M-077 cleanup: temporary containers and network removed/);
  assert.equal((http.match(/^test\('/gm)||[]).length,6);
  assert.match(http,/M126_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M126_IDENTITY_LOCK_NOT_OBSERVED/);
  assert.match(http,/M126_UNRELATED_STUDENT_WAS_GLOBAL_BLOCKED/);
  assert.match(http,/STALE_REVISION/);
  assert.match(http,/m126_student_mutation_audits/);
  // The audit-collision test MUST change the state before INSERT.
  // Otherwise SQL correctly returns NO_CHANGE and never tests rollback.
  assert.match(http,/status\(B,rev,'m126-full-student-update',!before\.is_active\)/);
  assert.match(http,/failed\.body\?\.code,'23505'/);
});

test('M-126 is unapproved, excludes active migration/UI, and keeps writer and archive gates false',()=>{
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.length,10);
  assert.ok(writer.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(writer.surfaceGates.find(x=>x.id==='student_master')
    .productionApproved,false);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  const pkg=JSON.parse(read('../package.json'));
  assert.match(pkg.scripts['qa:offline'],
    /tests\/m126-student-update-status-contract\.test\.mjs/);
  const docs=read('../docs/counselor-reports/m126-student-update-status.md');
  assert.match(docs,/Production tetap BLOCKED/);
  assert.match(docs,/disposable Docker fixture/);
  assert.match(docs,/M-125 GET\/UPDATE\/STATUS remain fail-closed/);
});
