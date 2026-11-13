// M-106: OFFLINE-ONLY preflight for shared teacher and subject master writers.
// NO school database, no network, no deployed migration, no route activation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const data=JSON.parse(read('./fixtures/m106-shared-master-preflight.json'));
const core=read('../supabase/migrations/20260810000100_core_schema.sql');
const source=JSON.parse(read('./fixtures/m061-source-writer-manifest.json'));
const protocol=JSON.parse(read('./fixtures/m081-writer-coordination-contract.json'));
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const m082=read('./fixtures/m082-scoped-epoch-locks.sql');
const m082Http=read('./m082-epoch-student-lock-postgrest.test.mjs');
const m104=read('./fixtures/m104-scoped-journal-writer-cutover.sql');
const preview=read('../server/api/_lib/studentMonthlyPreview.js');
const pkg=JSON.parse(read('../package.json'));

test('M-106 inventories both active master source and endpoint writers, not only PATCH',()=>{
  assert.equal(data.milestone,'M-106');
  assert.equal(data.status,'source_only_shared_master_cutover_preflight_blocked');
  assert.equal(data.activateProduction,false);
  assert.equal(data.migrateDatabase,false);
  assert.equal(data.testedAgainstSchoolData,false);
  assert.deepEqual(data.surfaces.map(x=>x.id),[
    'teacher_shared_master','subject_shared_master'
  ]);
  for(const s of data.surfaces){
    const actual=source.surfaces.find(x=>x.id===s.id);
    const gate=gates.surfaceGates.find(x=>x.id===s.id);
    assert.ok(actual&&gate,'M106_UNINVENTORIED_MASTER '+s.id);
    assert.equal(s.table,actual.source);
    assert.equal(s.sourceCode,actual.api);
    assert.deepEqual(s.routes,actual.routes);
    assert.equal(s.approved,false);
    const body=read('../'+s.sourceCode);
    for(const fn of [s.createFunction,s.updateFunction,s.statusFunction])
      assert.ok(body.includes(fn),'M106_MISSING_MASTER_WRITER '+fn);
    assert.match(body,/method: 'POST'/);
    assert.match(body,/method: 'PATCH'/);
    assert.ok(body.includes('supabaseRest('),'M106_MASTER_DIRECT_REST_WRITER_MISSING');
    assert.ok(body.includes(s.table+'?'),'M106_WRITER_CHANGED_TABLE '+s.id);
    for(const route of s.routes){
      const routeCode=read('../'+route);
      assert.match(routeCode,/requireAdminSession/);
      assert.match(routeCode,/enforceRateLimit/);
      assert.doesNotMatch(routeCode,/m106_/);
    }
  }
});

test('M-106 confirms old direct service grants, epoch bypass and shared report join',()=>{
  assert.match(core,/grant select, insert, update, delete on table public\.teachers, public\.subjects,/i);
  assert.match(core,/grant select, insert, update, delete on table public\.teachers, public\.subjects,[\s\S]*?to service_role;/i);
  assert.match(core,/create table if not exists public\.teachers/);
  assert.match(core,/create table if not exists public\.subjects/);
  assert.match(m082,/update public\.m082_master_epoch set revision=revision\+1/);
  assert.match(m082,/update public\.teachers set name=p_new_name/);
  assert.match(m082Http,/M082_MASTER_BYPASS/);
  assert.match(m082Http,/uncoordinated direct teacher PATCH still bypasses epoch/);
  assert.match(m104,/select revision into strict v_epoch from public\.m082_master_epoch/);
  assert.match(m104,/where id=1 for share/);
  assert.match(preview,/teachers\(name\),subjects\(name\)/);
  assert.match(preview,/const teacher=single\(journal\.teachers\)/);
  assert.match(preview,/const subject=single\(journal\.subjects\)/);
  assert.equal(data.knownBypassTest,'tests/m082-epoch-student-lock-postgrest.test.mjs');
  assert.equal(data.sharedMasterEpoch,'public.m082_master_epoch');
});

test('M-106 requires global or fanout master coordination, not lone student gates',()=>{
  const expected=['teacher_shared_master','subject_shared_master'];
  for(const id of expected){
    const selected=data.surfaces.find(x=>x.id===id);
    const rule=protocol.surfaces.find(x=>x.id===id);
    const gate=gates.surfaceGates.find(x=>x.id===id);
    assert.ok(selected&&rule&&gate);
    assert.equal(rule.coordination,'shared_master_epoch_writer');
    assert.equal(rule.liveWritersCoordinated,false);
    assert.equal(rule.enableProduction,false);
    assert.equal(gate.noDirectWriteBypassProven,false);
    assert.equal(gate.coordinatedOnLiveEndpoints,false);
    assert.equal(gate.productionApproved,false);
    assert.ok(gate.surfaceSpecificProofs.includes('all_referencing_students_fanout'));
    assert.match(selected.requiredCoordination,/master_epoch_UPDATE_before_/);
    assert.match(selected.requiredStaffBoundary,/revocable_staff_role_and_referenced_student_scope/);
    assert.equal(selected.approved,false);
  }
  for(const token of [
    'deny_effective_service_role_direct_insert_update_delete_on_teachers_and_subjects',
    'prove_m082_master_epoch_writer_blocks_m104_journal_epoch_reader_and_snapshot_archive',
    'prove_renames_and_activation_toggles_invalidate_all_referencing_students_months',
    'provide_preinsert_identity_reservation_for_missing_master_create_keys',
    'prove_actor_audit_idempotency_and_transaction_rollback',
    'make_narrowly_owned_non_BYPASSRLS_production_RPC_and_connect_real_staff_cookie',
    'complete_all_other_m095_source_writer_cutovers_and_m090_archive_release_gates'
  ])assert.ok(data.unresolved.includes(token),'M106_MISSING_PRODUCTION_BLOCKER '+token);
  assert.equal(data.releaseBlocked,true);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  assert.ok(gates.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
});

test('M-106 stays source-only, makes no school DB or active route change',()=>{
  const spec=read('../docs/counselor-reports/m106-shared-master-preflight.md');
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.match(spec,/Production tetap BLOCKED/);
  assert.match(spec,/101\/101/);
  assert.match(spec,/77\/77/);
  assert.match(spec,/source-only/);
  assert.equal(pkg.scripts['qa:offline'].includes(
    'tests/m106-shared-master-preflight.test.mjs'),true);
  assert.doesNotMatch(runner,/m106-shared-master/);
  assert.equal(data.environment,'offline_source_review_only');
  assert.equal(data.migrateDatabase,false);
  assert.equal(data.activateProduction,false);
  assert.equal(data.testedAgainstSchoolData,false);
});
