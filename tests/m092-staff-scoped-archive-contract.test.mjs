// M-092: offline guards for test-only real PostgreSQL staff/scope/audit smoke.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('./fixtures/m092-staff-scoped-archive-audit.sql');
const m049=read('./fixtures/m049-scoped-object-atomic-audit.sql');
const m042=read('./fixtures/m042-staff-audit-prototype.sql');
const baseAcademicFixture=read('./postgrest-academic-fixture.sql');
const http=read('./m092-staff-scoped-archive-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const active=read('../server/api/admin/report-draft-archives.js');
const doc=read('../docs/counselor-reports/m092-staff-scoped-archive-audit.md');

test('M-092 DB staff session and student scope are locked within archive/audit RPC',()=>{
  assert.match(sql,/M-092 CI-ONLY/);
  assert.match(sql,/NEVER a school Supabase migration/);
  assert.match(sql,/security definer/i);
  assert.match(sql,/set search_path=pg_catalog,pg_temp/i);
  assert.match(sql,/from public\.m047_staff_sessions t/);
  assert.match(sql,/join m042_audit_prototype\.staff_identities s/);
  assert.match(sql,/join public\.m049_staff_student_scopes g/);
  assert.match(sql,/t\.revoked_at is null and t\.expires_at>clock_timestamp\(\)/);
  assert.match(sql,/s\.m047_auth_epoch=t\.auth_epoch/);
  assert.match(sql,/s\.role='academic_admin'/);
  assert.match(sql,/g\.grant_kind='manage'/);
  assert.match(sql,/for share of t,s,g/);
  const scopeAt=sql.indexOf('for share of t,s,g;');
  const archiveAt=sql.indexOf('v_archive:=public.m089_guarded_archive_boundary');
  const auditAt=sql.indexOf('insert into m042_audit_prototype.academic_action_events');
  assert.ok(scopeAt>=0&&scopeAt<archiveAt&&archiveAt<auditAt);
  assert.match(sql,/STAFF_SCOPE_DENIED/);
});

test('M-092 audit failure must roll back archive and cannot bypass via raw RPC',()=>{
  assert.match(sql,/draft_snapshot_create/);
  assert.match(sql,/target_type,target_id/);
  // M-042 allows only success/reused; M-058 returns created/reused.
  // Normalize the AUDIT value, not the existing archive API status.
  assert.match(m042,/outcome text not null check \(outcome in \('success','reused'\)\)/);
  assert.match(sql,/v_audit_outcome:=case when v_outcome='created' then 'success' else 'reused' end;/);
  assert.match(sql,/'draft_snapshot_create',v_audit_outcome,'draft_archive',v_archive_id/);
  assert.doesNotMatch(sql,/'draft_snapshot_create',v_outcome,'draft_archive',v_archive_id/);
  assert.match(sql,/v_archive_id/);
  assert.match(sql,/p_request_id !~ /);
  assert.match(sql,/revoke all on function public\.m092_archive_with_staff_scope/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.match(http,/M092_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M092_AUDIT_FAILURE_DID_NOT_ROLLBACK_ARCHIVE/);
  assert.match(http,/M092_ANONYMOUS_ARCHIVE_ALLOWED/);
  assert.match(http,/M092_DUPLICATE_AUDIT_NOT_REJECTED/);
  assert.match(http,/m047_revoke_staff_session/);
  assert.match(http,/m092-denied-cross-student/);
  assert.equal((http.match(/\btest\('/g)||[]).length,4);
  assert.doesNotMatch(active,/m092_archive_with_staff_scope|m089_guarded_archive_boundary/);
});

test('M-092 runs after M-089 in a disposable Docker-only PostgREST runner',()=>{
  const at=x=>runner.indexOf(x);
  const fixt=[
    'tests/fixtures/m042-staff-audit-prototype.sql',
    'tests/fixtures/m047-staff-sessions.sql',
    'tests/fixtures/m049-scoped-object-atomic-audit.sql',
    'tests/fixtures/m092-staff-scoped-archive-audit.sql',
  ];
  for(const path of fixt)assert.ok(at(path)>at("M-089 PASS:"),
    'M092_FIXTURE_ORDER: '+path);
  assert.ok(at('tests/m092-staff-scoped-archive-postgrest.test.mjs')>
    at('tests/fixtures/m092-staff-scoped-archive-audit.sql'));
  assert.match(runner,/\$m092Archives\.Trim\(\) -ne '10'/);
  // M-049 already owns admin-A scope and two August synthetic archives.
  // A redundant INSERT would abort M-092 fixture before the HTTP tests.
  const seedBlock=sql.split('create function public.m092_archive_with_staff_scope')[0];
  assert.doesNotMatch(seedBlock,/values\s*\(\s*'47000000-0000-4000-8000-000000000001'/i);
  assert.match(seedBlock,/values\s*\(\s*'47000000-0000-4000-8000-000000000002'/i);
  assert.match(m049,/Fixed synthetic CI fixtures: admin can manage A but NOT B/);
  assert.match(m049,/20000000-0000-4000-8000-000000000071','2026-08-01'/);
  assert.match(m049,/20000000-0000-4000-8000-000000000072','2026-08-01'/);
  assert.match(http,/M092_PREEXISTING_AUGUST_ARCHIVE_DAMAGED/);
  assert.match(http,/COUNSELOR_CHANGED/);
  assert.match(http,/rows\('2026-10-01'\)/);
  assert.match(http,/rows\('2026-12-01'\)/);
  assert.match(http,/M092_AUDIT_FAILURE_DID_NOT_ROLLBACK_ARCHIVE/);
  assert.match(runner,/rolled back failed December audit/);
  // October has a verified counselor; December has no source journal
  // or counselor rows in the disposable fixture. Preserve this distinction.
  assert.match(baseAcademicFixture,/'2026-10-01','Observasi terverifikasi M010'/);
  assert.doesNotMatch(baseAcademicFixture,/2026-12-01/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.match(doc,/belum (?:diuji|terbukti)/i);
  assert.match(doc,/tidak.*Production/i);
});
