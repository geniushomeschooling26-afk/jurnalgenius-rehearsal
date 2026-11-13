// M-091: requirements-only archive staff authorization transaction model.
// This is NOT a database implementation or a production readiness assertion.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const contract=JSON.parse(read('./fixtures/m091-atomic-archive-authorization-contract.json'));
const current=read('../server/api/admin/report-draft-archives.js');
const m047=read('./fixtures/m047-staff-sessions.sql');
const m049=read('./fixtures/m049-scoped-object-atomic-audit.sql');
const m050=read('./fixtures/m050-concurrent-audit-idempotency.sql');
const m089=read('./fixtures/m089-restricted-archive-entrypoint.sql');
const m090=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const steps=contract.orderedSteps;
const ids=steps.map(x=>x.id);
const order=id=>ids.indexOf(id);
const required=x=>{assert.ok(order(x)>=0,'M091_MISSING_TRANSACTION_STEP: '+x);};

test('M-091 contract is nonactive and its twelve steps form a single transaction boundary',()=>{
  assert.equal(contract.status,'test_only_transaction_authorization_contract');
  assert.equal(contract.productionReady,false);
  assert.equal(contract.activated,false);
  assert.equal(steps.length,12);
  assert.equal(new Set(ids).size,steps.length);
  assert.equal(steps[0].id,'validate_http_request');
  assert.equal(steps[0].phase,'server');
  assert.equal(steps[1].id,'begin_transaction');
  assert.equal(steps.at(-1).id,'commit');
  for(const step of steps.slice(1))assert.equal(step.phase,'database',step.id);
  assert.equal(contract.transactionalFrom,'begin_transaction');
  assert.equal(contract.transactionalThrough,'commit');
});

test('M-091 verifies revocable real-staff identity and student scope INSIDE the archive transaction',()=>{
  for(const id of ['verify_session_and_staff','authorize_student_scope',
    'lock_shared_master_epoch','lock_student_and_journal'])
    required(id);
  assert.ok(order('begin_transaction')<order('verify_session_and_staff'));
  assert.ok(order('verify_session_and_staff')<order('authorize_student_scope'));
  assert.ok(order('authorize_student_scope')<order('lock_shared_master_epoch'));
  assert.ok(order('lock_shared_master_epoch')<order('lock_student_and_journal'));
  const identity=steps[order('verify_session_and_staff')].requires;
  for(const invariant of ['session_not_revoked','session_not_expired',
    'staff_active','role_academic_admin','auth_epoch_matches',
    'stable_row_locks']) assert.ok(identity.includes(invariant));
  const scope=steps[order('authorize_student_scope')].requires;
  for(const invariant of ['exact_student_id','archive_create_permission',
    'current_scope_not_revoked','stable_scope_row_lock'])
    assert.ok(scope.includes(invariant));
  assert.ok(contract.neverAcceptFromBody.includes('sessionDigest'));
  assert.ok(contract.neverAcceptFromBody.includes('staffId'));
  assert.ok(contract.neverAcceptFromBody.includes('role'));
});

test('M-091 validates sources, derives metadata/hash and atomically inserts archive plus audit',()=>{
  const ordered=['lock_student_and_journal','read_and_validate_all_sources',
    'derive_metadata_and_snapshot','derive_trusted_digest',
    'insert_or_verify_immutable_archive','append_actor_audit','commit'];
  for(const id of ordered)required(id);
  for(let i=1;i<ordered.length;i++)
    assert.ok(order(ordered[i-1])<order(ordered[i]),
      'M091_UNSAFE_ORDER: '+ordered[i-1]+' -> '+ordered[i]);
  assert.ok(steps[order('read_and_validate_all_sources')].requires
    .includes('submitted_counselor_included'));
  for(const key of ['trusted_missing','trusted_warnings'])
    assert.ok(steps[order('derive_metadata_and_snapshot')].requires.includes(key));
  assert.ok(steps[order('derive_trusted_digest')].requires
    .includes('single_canonical_byte_contract'));
  const audit=steps[order('append_actor_audit')].requires;
  for(const key of ['verified_staff_actor','unique_request_id',
    'append_only_audit']) assert.ok(audit.includes(key));
});

test('M-091 fail-closed cases include revocation races, object substitution and audit rollback',()=>{
  assert.equal(contract.failClosedCases.length,14);
  for(const caseName of ['expired_or_revoked_session','reverted_role_epoch',
    'auditor_attempts_create','staff_without_student_scope',
    'scope_revoked_concurrently','student_id_substituted',
    'journal_membership_changed','snapshot_metadata_modified',
    'audit_insert_failure','uncoordinated_direct_service_role_write'])
    assert.ok(contract.failClosedCases.includes(caseName),'Missing '+caseName);
  assert.deepEqual(contract.forbiddenActivations,[
    'DO_NOT_DEPLOY','DO_NOT_MERGE_PR_3','DO_NOT_MODIFY_SCHOOL_DATABASE',
    'DO_NOT_ENABLE_DORMANT_STAFF_LOGIN','DO_NOT_CHANGE_APPROVED_PDF_XLSX',
  ]);
  assert.equal(m090.productionReady,false);
  assert.ok(Object.values(m090.releaseGates).every(x=>x===false));
});

test('M-091 references existing test-only M-047, M-049 and M-050 transaction patterns',()=>{
  assert.match(m047,/create table public\.m047_staff_sessions/);
  assert.match(m047,/m047_auth_epoch/);
  assert.match(m047,/revoked_at is null/);
  assert.match(m049,/create function public\.m049_authorize_scoped_object/);
  assert.match(m049,/m049_staff_student_scopes/);
  assert.match(m049,/m047_auth_epoch/);
  assert.match(m050,/create function public\.m050_save_synthetic_note_once/);
  assert.match(m050,/for update;/);
  assert.match(m050,/m047_auth_epoch/);
  assert.deepEqual(contract.referenceFixtures,[
    'tests/fixtures/m047-staff-sessions.sql',
    'tests/fixtures/m049-scoped-object-atomic-audit.sql',
    'tests/fixtures/m050-concurrent-audit-idempotency.sql',
    'tests/fixtures/m089-restricted-archive-entrypoint.sql',
  ]);
});

test('M-091 leaves live endpoints and privileged M-089 definer untouched',()=>{
  const pkg=JSON.parse(read('../package.json'));
  const preview=read('../server/api/_lib/studentMonthlyPreview.js');
  const doc=read('../docs/counselor-reports/m091-atomic-staff-archive-authorization.md');
  assert.match(current,/requireAcademicSession/);
  assert.doesNotMatch(current,/m091_|authorizeIndividualAcademicRequest/);
  assert.match(m089,/SECURITY DEFINER owner is test postgres superuser/);
  assert.doesNotMatch(m089,/p_session_digest/);
  assert.match(preview,/status=in\.\(submitted,verified\)/);
  assert.match(preview,/reportType:'internal_preview',finalized:false,issuable:false/);
  assert.match(pkg.scripts['qa:offline'],/tests\/m091-archive-authorization-contract\.test\.mjs/);
  assert.match(doc,/belum diimplementasikan/i);
  assert.match(doc,/tidak.*Production/i);
});
