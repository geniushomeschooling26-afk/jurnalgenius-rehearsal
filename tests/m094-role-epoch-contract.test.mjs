// M-094 static safety contract. SQL/HTTP concurrency is run by owner Docker.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('./fixtures/m094-staff-role-epoch-race.sql');
const http=read('./m094-role-epoch-revocation-postgrest.test.mjs');
const m047=read('./fixtures/m047-staff-sessions.sql');
const m093=read('./fixtures/m093-concurrent-staff-revocation.sql');
const m042=read('./fixtures/m042-staff-audit-prototype.sql');
const academicFixture=read('./postgrest-academic-fixture.sql');
const m092Http=read('./m092-staff-scoped-archive-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const doc=read('../docs/counselor-reports/m094-role-epoch-and-audit-rollback-races.md');
const route=read('../server/api/admin/report-draft-archives.js');
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-094 role transition uses existing monotonic auth epoch, not new staff login',()=>{
  assert.match(sql,/M-094 CI ONLY/);
  assert.match(sql,/Never deploy to school Supabase/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/set search_path=pg_catalog,pg_temp/i);
  assert.match(sql,/m047_issue_staff_session\(repeat\('e',64\)/);
  assert.match(sql,/create function public\.m094_set_test_staff_role/);
  assert.match(sql,/p_role not in \('academic_admin','academic_auditor'\)/);
  assert.match(sql,/update m042_audit_prototype\.staff_identities s/);
  assert.match(sql,/returning s\.m047_auth_epoch into v_epoch/);
  assert.match(m047,/create trigger m047_staff_authorization_epoch/);
  assert.match(m047,/new\.m047_auth_epoch:=old\.m047_auth_epoch\+1/);
  assert.match(m047,/or new\.active is distinct from old\.active/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.doesNotMatch(route,/m094_set_test_staff_role|m094_test_admin_epoch/);
  assert.ok(release.productionReady===false);
  assert.ok(Object.values(release.releaseGates).every(x=>x===false));
});

test('M-094 HTTP proves role-change blocking, stale epoch and rollback while revocation waits',()=>{
  assert.match(http,/M094_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M094_ROLE_CHANGED_BEFORE_AUTHORIZED_ARCHIVE_COMMIT/);
  assert.match(http,/epoch:baseline\.body\.epoch\+1/);
  assert.match(http,/epoch:baseline\.body\.epoch\+2/);
  assert.match(http,/M094_STALE_SESSION_REACTIVATED_AFTER_ROLE_RESTORE/);
  assert.match(http,/m047_resolve_staff_session/);
  assert.match(http,/m047_issue_staff_session/);
  assert.match(m093,/for share of t,s,g/);
  assert.match(http,/M094_REVOKED_WHILE_FAILED_ARCHIVE_STILL_HELD_LOCKS/);
  assert.match(http,/M094_DUPLICATE_AUDIT_DID_NOT_FAIL/);
  assert.match(http,/M094_EXPECTED_AUDIT_UNIQUE_23505/);
  assert.match(http,/M094_AUDIT_ROLLBACK_LEFT_ORPHAN_ARCHIVE/);
  assert.match(http,/m092-july-first/);
  // September intentionally has source-backed counselor; December does not.
  // The duplicate-audit test MUST use December, else it fails earlier with
  // COUNSELOR_CHANGED and never proves rollback of the new archive.
  assert.match(academicFixture,/'2026-09-01','September M010'/);
  assert.doesNotMatch(academicFixture,/2026-12-01/);
  assert.match(http,/code:'COUNSELOR_CHANGED'/);
  assert.match(http,/m094-september-stale-source/);
  assert.match(http,/held\(sessionF,'2026-12-01',december,dupId\)/);
  assert.match(http,/monthRows\('2026-12-01'\)/);
  assert.match(http,/M094_STALE_SOURCE_MUST_NOT_CREATE_ARCHIVE/);
  assert.match(m092Http,/monthSnapshot\(july,'2026-12-01'\)/);
  assert.match(m092Http,/M092_AUDIT_FAILURE_DID_NOT_ROLLBACK_ARCHIVE/);
  assert.match(m042,/constraint m042_one_action_per_request unique \(request_id,action\)/);
  assert.match(http,/M094_ANON_ROLE_CHANGE_ALLOWED/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.equal((http.match(/\btest\('/g)||[]).length,3);
});

test('M-094 executes last in disposable Docker and never changes school DB or live API',()=>{
  const fixture='tests/fixtures/m094-staff-role-epoch-race.sql';
  const testFile='tests/m094-role-epoch-revocation-postgrest.test.mjs';
  assert.ok(runner.indexOf('M-093 PASS:')<runner.indexOf(fixture));
  assert.ok(runner.indexOf(fixture)<runner.indexOf(testFile));
  assert.match(runner,/\$m094Archives\.Trim\(\) -ne '13'/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--volume|--mount)\b/);
  const scripts=JSON.parse(read('../package.json')).scripts;
  assert.match(scripts['qa:offline'],
    /tests\/m094-role-epoch-contract\.test\.mjs/);
  assert.match(doc,/belum diuji ulang/i);
  assert.match(doc,/(?:belum|tidak) layak Production/i);
  assert.match(doc,/14 release gate|Keempat belas release gate/);
});
