// M-123 offline source contract. Runtime SQL proof lives in the internal
// M-077 Docker runner. Never requires Supabase school configuration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('M-123 PostgREST function is private, invoker-exposed and reuses atomic M-121 locks',()=>{
  const sql=read('./fixtures/m123-staff-master-scoped-list.sql');
  const m121=read('./fixtures/m121-atomic-master-bootstrap.sql');
  const handler=read('../server/api/_lib/staffMasterPreviewRead.js');
  assert.match(sql,/DOCKER-ONLY/);
  assert.match(sql,/NEVER DEPLOY/);
  assert.match(sql,/set local role m108_master_owner/);
  assert.match(sql,/m108_master_private\.m121_master_bootstrap_for_staff\(p_session_digest\)/);
  assert.match(sql,/m108_master_private\.m116_master_list_for_staff/);
  assert.match(sql,/create function public\.m116_master_list_for_staff/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/M123_PRIVILEGE_BOUNDARY_BROKEN/);
  assert.match(m121,/for share of t,s,g_teacher,g_subject/);
  assert.match(m121,/where id=1 for share/);
  assert.match(handler,/rpc\/m116_master_list_for_staff/);
  assert.doesNotMatch(handler,/listAdminTeachers|listAdminSubjects/);
});

test('M-123 legacy-code adaptation is strictly synthetic after prior canonical tests',()=>{
  const sql=read('./fixtures/m123-staff-master-scoped-list.sql');
  const m111=read('./fixtures/m111-master-canonical-db.sql');
  assert.match(m111,/M111-LEGACY-TEACH/);
  assert.match(m111,/M111-LEGACY-SUBJECT/);
  assert.match(sql,/M123_EXPECT_LEGACY_NONCANONICAL_FIXTURE/);
  assert.match(sql,/update public\.teachers set code=lower\(code\)/);
  assert.match(sql,/update public\.subjects set code=lower\(code\)/);
  assert.match(sql,/M123_FIXTURE_DATA_NOT_CANONICAL/);
  assert.match(sql,/M123_MASTER_LIST_TOO_LARGE/);
  assert.match(sql,/limit 5001/);
  assert.doesNotMatch(sql,/student_report_draft_archives\s+(?:set|values)/);
  assert.doesNotMatch(sql,/insert into public\.m107_master_global_grants/);
  assert.doesNotMatch(sql,/update m042_audit_prototype\.staff_identities/);
});

test('M-123 runner proves both lists and epoch-lock race before M-122 revocation',()=>{
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  const tests=read('./m123-staff-master-list-postgrest.test.mjs');
  const m113=runner.indexOf('M-113 PASS:');
  const m121=runner.indexOf('M-121 atomic bootstrap in disposable');
  const m123=runner.indexOf("  # M-123: fulfill");
  const m122=runner.indexOf("  # M-111 already restored");
  assert.ok(m113>=0&&m121>m113&&m123>m121&&m122>m123);
  assert.match(runner,/m123-staff-master-scoped-list\.sql/);
  assert.match(runner,/m123-staff-master-list-postgrest\.test\.mjs/);
  assert.match(runner,/--internal \$network/);
  assert.match(runner,/M-077 cleanup: temporary containers and network removed/);
  assert.equal((tests.match(/^test\('/gm)||[]).length,5);
  assert.match(tests,/M123_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(tests,/executePreviewStaffMasterList/);
  assert.match(tests,/m082_epoch_reader_active/);
  assert.match(tests,/M123_WRITER_BYPASSED_LIST_EPOCH_LOCK/);
  assert.match(tests,/m108_guarded_master_write/);
  assert.match(tests,/m107_master_write_audits/);
  assert.match(tests,/session\(n\)/);
});

test('M-123 leaves UI design unchanged, source and archive gates false, PR Draft',()=>{
  const server=read('../server/api/_lib/staffMasterPreviewRead.js');
  assert.match(server,/staffMasterPreviewEnvironmentReady/);
  assert.match(server,/staffSessionDigestFromRequest/);
  assert.match(server,/Cache-Control/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.productionReady,false);
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(archive.productionReady,false);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m123-staff-master-list-contract.test.mjs'));
  assert.match(read('../docs/counselor-reports/m123-staff-master-scoped-list.md'),
    /Production tetap BLOCKED/);
});
