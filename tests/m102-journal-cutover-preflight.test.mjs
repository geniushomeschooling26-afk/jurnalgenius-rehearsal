// M-102: journal cutover preflight. Source-only; no direct DB or school access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {journalImpact} from './helpers/m081-journal-impact.mjs';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const exists=p=>existsSync(new URL(p,import.meta.url));
const contract=JSON.parse(read('./fixtures/m102-journal-cutover-preflight.json'));
const inventory=JSON.parse(read('./fixtures/m061-source-writer-manifest.json'));
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const route=read('../server/api/journals.js');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const createSql=read('../supabase/migrations/20260810000200_create_journal_rpc.sql');
const updateSql=read('../supabase/migrations/20260810000300_update_journal_rpc.sql');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const C='20000000-0000-4000-8000-000000000073';

test('M-102 maps active create and replace routes without pretending to mount them',()=>{
  assert.equal(contract.status,'preflight_only_fail_closed');
  assert.equal(contract.environment,'source_only_no_school_db');
  assert.equal(contract.activeRouteChanged,false);
  assert.equal(contract.activateJournalWriters,false);
  assert.match(route,/operation === 'update'/);
  for(const id of ['journal_create','journal_replace']){
    const item=inventory.surfaces.find(x=>x.id===id);
    assert.ok(item&&item.api==='server/api/journals.js');
    assert.ok(route.includes(item.writeTokens[0]),'M102_ROUTE_CHANGED_'+id);
  }
  assert.equal(contract.paths.createRpc,'create_journal_from_payload');
  assert.equal(contract.paths.replaceRpc,'update_journal_from_payload');
});

test('M-102 inventories legacy journal RPCs and verifies Docker-only baseline is after M-101',()=>{
  const p=contract.paths;
  assert.equal(exists('../'+p.createMigration),p.createMigrationFound,
    'M102_CREATE_MIGRATION_PRESENCE_CHANGED_REVIEW_REQUIRED');
  assert.equal(exists('../'+p.replaceMigration),p.replaceMigrationFound,
    'M102_UPDATE_MIGRATION_PRESENCE_CHANGED_REVIEW_REQUIRED');
  assert.equal(runner.includes("'"+p.createMigration+"'"),p.createMigrationLoadedInRunner);
  assert.equal(runner.includes("'"+p.replaceMigration+"'"),p.replaceMigrationLoadedInRunner);
  assert.equal(p.createMigrationLoadedInRunner,true);
  assert.equal(p.replaceMigrationLoadedInRunner,true);
  const m101Done=runner.indexOf("Write-Host 'M-101 PASS:");
  const createLoad=runner.indexOf("'"+p.createMigration+"'",m101Done);
  const replaceLoad=runner.indexOf("'"+p.replaceMigration+"'",m101Done);
  const m103Suite=runner.indexOf('tests/m103-journal-legacy-postgrest.test.mjs',m101Done);
  assert.ok(m101Done>=0&&createLoad>m101Done&&
    replaceLoad>createLoad&&m103Suite>replaceLoad,
    'M102_LEGACY_JOURNAL_LOAD_ORDER_CHANGED');
  assert.doesNotMatch(runner.slice(0,m101Done),
    /20260810000200_create_journal_rpc.sql|20260810000300_update_journal_rpc.sql/);
  assert.ok(contract.gaps.includes(
    'legacy_journal_rpc_exercised_only_in_unsecured_m103_docker_baseline'));
  assert.ok(contract.gaps.includes('legacy_create_rpc_security_definer_granted_to_service_role'));
  assert.match(createSql,/create or replace function public\.create_journal_from_payload\(payload jsonb\)/i);
  assert.match(createSql,/security definer/i);
  assert.match(createSql,/grant execute on function public\.create_journal_from_payload\(jsonb\) to service_role/i);
  assert.match(createSql,/insert into public\.journals/i);
  assert.match(createSql,/insert into public\.journal_students/i);
  assert.doesNotMatch(createSql,/m059_take_student_gate|m082_master_epoch/i);
  assert.ok(contract.gaps.includes('legacy_update_rpc_security_definer_granted_to_service_role'));
  assert.match(updateSql,/security definer/i);
  assert.match(updateSql,/grant execute on function public\.update_journal_from_payload\(jsonb\) to service_role/i);
  assert.match(updateSql,/delete from public\.journal_students/i);
  assert.match(updateSql,/insert into public\.journal_students/i);
  assert.doesNotMatch(updateSql,/m059_take_student_gate|m082_master_epoch/i);
});

test('M-102 preserves removed pupil and both months for a cross-year journal move',()=>{
  const effect=journalImpact({operation:'replace',oldStudentIds:[B,A,B],
    newStudentIds:[C,A],oldDate:'2026-12-31',newDate:'2027-01-01'});
  assert.deepEqual(effect.studentIds,[A,B,C]);
  assert.deepEqual(effect.months,['2026-12','2027-01']);
  assert.equal(Object.isFrozen(effect.studentIds),true);
  const created=journalImpact({operation:'create',newStudentIds:[B,A,B],
    newDate:'2027-02-01'});
  assert.deepEqual(created.studentIds,[A,B]);
  assert.deepEqual(created.months,['2027-02']);
});

test('M-102 refuses invalid journal impact rather than silently losing membership',()=>{
  for(const input of [
    {operation:'replace',oldStudentIds:[A],newStudentIds:[],
      oldDate:'2026-12-31',newDate:'2027-01-01'},
    {operation:'replace',oldStudentIds:[A],newStudentIds:[B],
      oldDate:'2026-02-29',newDate:'2026-03-01'},
    {operation:'create',newStudentIds:['invalid'],newDate:'2027-01-01'},
    {operation:'create',oldStudentIds:[A],newStudentIds:[B],newDate:'2027-01-01'},
  ])assert.throws(()=>journalImpact(input),/M081_/);
});

test('M-102 remains blocked: no M-095 writer approval and no M-090 release gate',()=>{
  assert.equal(contract.productionReady,false);
  assert.equal(contract.m101UserEvidence.offlinePass,86);
  assert.equal(contract.m101UserEvidence.httpPass,64);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  for(const id of ['journal_create','journal_replace']){
    const item=gates.surfaceGates.find(x=>x.id===id);
    assert.ok(item);
    for(const field of ['noDirectWriteBypassProven','coordinatedOnLiveEndpoints',
      'sameTransactionAuthorizationProvenLive','actorAuditAndRollbackProvenLive',
      'productionApproved'])assert.equal(item[field],false,id+': '+field);
  }
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(v=>v===false).length,14);
  assert.equal(contract.requiredHttpProofs.length,9);
  assert.match(read('../docs/counselor-reports/m102-journal-cutover-preflight.md'),
    /Production tetap BLOCKED/);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m102-journal-cutover-preflight.test.mjs'));
});
