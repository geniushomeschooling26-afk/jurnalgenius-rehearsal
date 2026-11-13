import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {journalImpact} from './helpers/m081-journal-impact.mjs';

const file=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const inventory=JSON.parse(file('./fixtures/m061-source-writer-manifest.json'));
const plan=JSON.parse(file('./fixtures/m081-writer-coordination-contract.json'));
const byId=new Map(plan.surfaces.map(x=>[x.id,x]));
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const C='20000000-0000-4000-8000-000000000073';

test('M-081 covers all M-061 writer surfaces, no duplicate or falsely coordinated path',()=>{
  assert.equal(plan.milestone,'M-081');
  assert.equal(plan.status,'design_only_fail_closed');
  assert.equal(plan.allowProduction,false);
  assert.equal(plan.activateGate,false);
  assert.equal(plan.validatedAgainst,'tests/fixtures/m061-source-writer-manifest.json');
  const actual=plan.surfaces.map(x=>x.id);
  const expected=inventory.surfaces.map(x=>x.id);
  assert.equal(new Set(actual).size,actual.length,'duplicate coordination surface');
  assert.deepEqual([...actual].sort(),[...expected].sort());
  for(const entry of plan.surfaces){
    assert.ok(entry.reason.length>45,entry.id);
    assert.ok(entry.scope&&entry.coordination&&entry.requiredSafeguards.length,entry.id);
    assert.equal(entry.liveWritersCoordinated,false,entry.id);
    assert.equal(entry.enableProduction,false,entry.id);
    assert.ok(entry.requiredSafeguards.includes('staff_scope'),entry.id);
    assert.ok(entry.requiredSafeguards.includes('same_transaction_audit'),entry.id);
  }
});

test('M-081 journal replace locks old and new membership plus old and new months',()=>{
  assert.ok(byId.get('journal_replace').requiredSafeguards.includes('removed_students_included'));
  assert.ok(byId.get('journal_replace').requiredSafeguards.includes('recheck_membership'));
  const impact=journalImpact({
    operation:'replace',
    oldStudentIds:[C,A,B,A],
    newStudentIds:[B,C],
    oldDate:'2026-09-30',newDate:'2026-10-01',
  });
  assert.deepEqual(impact.studentIds,[A,B,C],'removed A is still in locked union');
  assert.deepEqual(impact.months,['2026-09','2026-10']);
  assert.equal(Object.isFrozen(impact.studentIds),true);
  const create=journalImpact({
    operation:'create',
    newStudentIds:[B,A,B],
    newDate:'2026-10-31',
  });
  assert.deepEqual(create.studentIds,[A,B]);
  assert.deepEqual(create.months,['2026-10']);
  const sameMonth=journalImpact({
    operation:'replace',oldStudentIds:[A],newStudentIds:[A,B],
    oldDate:'2026-10-01',newDate:'2026-10-31',
  });
  assert.deepEqual(sameMonth.months,['2026-10']);
});

test('M-081 scope planner rejects malformed inputs rather than silently dropping pupils',()=>{
  for(const input of [
    {operation:'delete',newStudentIds:[A],newDate:'2026-10-01'},
    {operation:'create',newStudentIds:[],newDate:'2026-10-01'},
    {operation:'create',newStudentIds:[A],oldDate:'2026-09-30',newDate:'2026-10-01'},
    {operation:'replace',oldStudentIds:[A],newStudentIds:[B],newDate:'2026-10-01'},
    {operation:'replace',oldStudentIds:[A],newStudentIds:[B],oldDate:'2026-02-29',newDate:'2026-10-01'},
    {operation:'create',newStudentIds:['not-a-uuid'],newDate:'2026-10-01'},
    {operation:'create',newStudentIds:[A],newDate:'2026-13-01'},
    {operation:'create',newStudentIds:[A],newDate:'2026-10-00'},
  ])assert.throws(()=>journalImpact(input),/M081_/);
});

test('M-081 shared master labels need global epoch, not a lone student gate',()=>{
  for(const id of ['teacher_shared_master','subject_shared_master']){
    const s=byId.get(id);
    assert.equal(s.coordination,'shared_master_epoch_writer');
    assert.ok(s.requiredSafeguards.includes('shared_name_fanout'));
    assert.ok(s.requiredSafeguards.includes('epoch_before_mutation'));
    assert.ok(s.scope.includes('all_referencing_student_months'));
  }
  const archive=byId.get('archive_consumer');
  assert.equal(archive.coordination,'master_epoch_reader_then_student_gate');
  for(const rule of ['epoch_before_student_lock','atomic_source_reads',
    'server_canonical_sha256','immutable_insert','same_transaction_audit'])
    assert.ok(archive.requiredSafeguards.includes(rule),rule);
  assert.ok(plan.plannedProtocol.blockers.includes('shared_teacher_subject_fanout'));
});

test('M-081 never reintroduces counselor approval or ignores legacy review',()=>{
  assert.ok(byId.get('counselor_draft_submit').requiredSafeguards.includes(
    'submitted_enters_internal_preview'));
  assert.ok(byId.get('counselor_legacy_review').requiredSafeguards.includes(
    'legacy_route_review'));
  assert.match(file('../server/api/_lib/studentMonthlyPreview.js'),
    /status=in\.\(submitted,verified\)/);
  assert.match(file('../tests/fixtures/m059-student-write-gates.sql'),
    /DO NOT DEPLOY/);
  assert.ok(plan.plannedProtocol.blockers.includes('ungated_live_service_role_writes'));
});

test('M-081 stays offline and does not turn design into a deployed RPC',()=>{
  const pkg=JSON.parse(file('../package.json'));
  assert.match(pkg.scripts['qa:offline'],/tests\/m081-writer-coordination\.test\.mjs/);
  for(const entry of inventory.surfaces){
    const source=file('../'+entry.api);
    assert.doesNotMatch(source,/m059_take_student_gate|m059_cooperative_write|m058_multisource_archive_candidate/,
      'CI-only functions must not enter active code: '+entry.api);
  }
  assert.ok(plan.plannedProtocol.blockers.includes('staff_scope_and_session_revocation'));
  assert.ok(plan.plannedProtocol.blockers.includes('canonical_digest_trust'));
  assert.ok(plan.plannedProtocol.blockers.includes('transaction_deadlock_timeout_retry_coverage'));
  assert.match(file('../docs/counselor-reports/m081-complete-writer-coordination.md'),
    /jangan.*Production/i);
});
