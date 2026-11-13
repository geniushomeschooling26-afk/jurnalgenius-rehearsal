// M-095: source-only FAIL-CLOSED writer cutover readiness.
// No network, school DB, authentication activation or production migrations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const manifest=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const sources=JSON.parse(read('./fixtures/m061-source-writer-manifest.json'));
const design=JSON.parse(read('./fixtures/m081-writer-coordination-contract.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const byId=new Map(manifest.surfaceGates.map(x=>[x.id,x]));
const expected=new Map(sources.surfaces.map(x=>[x.id,x]));
const planned=new Map(design.surfaces.map(x=>[x.id,x]));

test('M-095 all ten source writer cutovers remain fail-closed; P1 master paths also block release',()=>{
  assert.equal(manifest.milestone,'M-095');
  assert.equal(manifest.status,'review_only_writer_cutover_blocked');
  assert.equal(manifest.environment,'no_school_supabase_access');
  assert.equal(manifest.productionReady,false);
  assert.equal(manifest.activateWriters,false);
  assert.equal(manifest.surfaceGates.length,10);
  assert.equal(byId.size,10,'M095_DUPLICATE_SURFACE');
  assert.deepEqual([...byId.keys()].sort(),[...expected.keys()].sort());
  assert.equal(manifest.surfaceGates.filter(x=>x.priority==='P0').length,8);
  assert.equal(manifest.surfaceGates.filter(x=>x.priority==='P1').length,2);
  for(const item of manifest.surfaceGates){
    for(const key of ['noDirectWriteBypassProven','coordinatedOnLiveEndpoints',
      'sameTransactionAuthorizationProvenLive','actorAuditAndRollbackProvenLive',
      'productionApproved']){
      assert.equal(item[key],false,item.id+': '+key+' must remain false');
    }
  }
  assert.equal(release.productionReady,false);
  assert.ok(Object.values(release.releaseGates).every(x=>x===false));
});

test('M-095 cutover matrix mirrors real M-061 route inventory and M-081 lock design',()=>{
  for(const gate of manifest.surfaceGates){
    const src=expected.get(gate.id),plan=planned.get(gate.id);
    assert.ok(src&&plan,'M095_UNINVENTORIED_WRITER: '+gate.id);
    assert.equal(gate.source,src.source);
    assert.equal(gate.priority,src.priority);
    assert.equal(gate.existingApi,src.api);
    assert.deepEqual(gate.existingRoutes,src.routes);
    assert.equal(gate.scope,plan.scope);
    assert.equal(gate.coordination,plan.coordination);
    assert.deepEqual(gate.mandatorySafeguards,plan.requiredSafeguards);
    assert.equal(plan.liveWritersCoordinated,false);
    assert.equal(plan.enableProduction,false);
    assert.ok(gate.phase&&gate.surfaceSpecificProofs.length>0,gate.id);
    const body=read('../'+gate.existingApi);
    for(const token of src.writeTokens)
      assert.ok(body.includes(token),'M095_REAL_WRITER_CHANGED: '+gate.id+' '+token);
  }
});

test('M-095 explicit REST bypass proofs must remain blockers until privilege cutover',()=>{
  const studentBypass=read('./m080-scoped-gate-postgrest.test.mjs');
  const masterBypass=read('./m082-epoch-student-lock-postgrest.test.mjs');
  assert.deepEqual(manifest.knownBypassProofs.map(x=>x.id),
    ['direct_student_patch','direct_teacher_patch']);
  assert.match(studentBypass,/direct PATCH bypasses it/);
  assert.match(studentBypass,/M080_DIRECT_BYPASS/);
  assert.match(masterBypass,/direct teacher PATCH still bypasses epoch/);
  assert.match(masterBypass,/M082_MASTER_BYPASS/);
  const gates=['student_master','teacher_shared_master','subject_shared_master'];
  for(const id of gates)assert.equal(byId.get(id).noDirectWriteBypassProven,false);
  assert.ok(manifest.productionReleaseConditions.includes(
    'no_direct_service_role_rest_writer_bypass'));
  assert.ok(manifest.phases.indexOf('inventory_and_deny_uncoordinated_direct_writes')<
    manifest.phases.indexOf('archive_without_global_table_locks_with_canonical_digest'));
});

test('M-095 journal and counselor cutover cannot be accepted with missing membership or approval semantics',()=>{
  const replace=byId.get('journal_replace');
  for(const proof of ['journal_identity_mutex','sorted_union_of_old_and_new_students',
    'old_and_new_months','removed_members_preserved_in_lock_scope',
    'revalidate_membership_under_lock'])
    assert.ok(replace.surfaceSpecificProofs.includes(proof),'M095_MISSING: '+proof);
  const create=byId.get('journal_create');
  assert.ok(create.surfaceSpecificProofs.includes('phantom_insert_protection'));
  const teacher=byId.get('teacher_shared_master');
  const subject=byId.get('subject_shared_master');
  assert.equal(teacher.coordination,'shared_master_epoch_writer');
  assert.equal(subject.coordination,'shared_master_epoch_writer');
  for(const gate of [teacher,subject])
    assert.ok(gate.surfaceSpecificProofs.includes('all_referencing_students_fanout'));
  assert.ok(byId.get('counselor_draft_submit').surfaceSpecificProofs.includes(
    'submitted_visible_without_admin_verification'));
  assert.ok(byId.get('counselor_legacy_review').surfaceSpecificProofs.includes(
    'no_new_mandatory_approval'));
  assert.ok(read('../server/api/_lib/studentMonthlyPreview.js')
    .includes('status=in.(submitted,verified)'));
});

test('M-095 global archive locks and active staff identity remain blockers, not silently enabled',()=>{
  const archive=byId.get('archive_consumer');
  for(const needed of ['no_global_share_table_locks',
    'source_derived_snapshot_and_metadata','canonical_hash_byte_agreement',
    'archive_and_actor_audit_atomic'])
    assert.ok(archive.surfaceSpecificProofs.includes(needed),needed);
  const archiveSQL=read('./fixtures/m058-multisource-atomic-snapshot.sql');
  assert.match(archiveSQL,/SHARE TABLE LOCKS block any writer/);
  const activeArchive=read('../server/api/admin/report-draft-archives.js');
  assert.match(activeArchive,/requireAcademicSession/);
  assert.doesNotMatch(activeArchive,/m095_|m059_take_student_gate/);
  assert.ok(manifest.productionReleaseConditions.includes(
    'real_staff_session_cookie_and_student_scope_in_transaction'));
  assert.equal(manifest.phases.at(-1),'concurrent_end_to_end_release_review');
  assert.equal(manifest.productionReleaseConditions.length,12);
  assert.equal(manifest.manifestSources.length,3);
  const pkg=JSON.parse(read('../package.json'));
  assert.ok(pkg.scripts['qa:offline']
    .includes('tests/m095-writer-cutover-readiness.test.mjs'));
  const docs=read('../docs/counselor-reports/m095-writer-cutover-readiness.md');
  assert.match(docs,/belum siap untuk Production/i);
  assert.match(docs,/tidak.*mengaktifkan/i);
});
