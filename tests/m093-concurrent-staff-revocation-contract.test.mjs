// M-093: offline structural checks; actual concurrency requires owner Docker.
// No Supabase staging, prod, active app, browser cookie, or persistent database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sql=read('./fixtures/m093-concurrent-staff-revocation.sql');
const http=read('./m093-concurrent-staff-revocation-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const active=read('../server/api/admin/report-draft-archives.js');
const notes=read('../docs/counselor-reports/m093-concurrent-staff-revocation.md');
const m047=read('./fixtures/m047-staff-sessions.sql');
const m049=read('./fixtures/m049-scoped-object-atomic-audit.sql');

test('M-093 verifies all session, staff and exact student scope rows before hold',()=>{
  assert.match(sql,/M-093 CI ONLY/);
  assert.match(sql,/NEVER DEPLOY/);
  assert.match(sql,/security definer/i);
  assert.match(sql,/set search_path=pg_catalog,pg_temp/i);
  assert.match(sql,/from public\.m047_staff_sessions t/);
  assert.match(sql,/join m042_audit_prototype\.staff_identities s/);
  assert.match(sql,/join public\.m049_staff_student_scopes g/);
  assert.match(sql,/g.student_id=p_student_id/);
  assert.match(sql,/t.revoked_at is null/);
  assert.match(sql,/s.m047_auth_epoch=t.auth_epoch/);
  assert.match(sql,/g.grant_kind='manage'/);
  assert.match(sql,/for share of t,s,g/);
  const acquire=sql.indexOf('for share of t,s,g;');
  const hold=sql.indexOf('perform pg_catalog.pg_sleep');
  const archive=sql.indexOf('return public.m092_archive_with_staff_scope');
  assert.ok(acquire>=0&&acquire<hold&&hold<archive);
  assert.match(sql,/m093_scoped_reader_active/);
  assert.match(sql,/RowShareLock/);
});

test('M-093 races actual revocation of held session and held student scope',()=>{
  assert.match(m047,/create function public.m047_revoke_staff_session/);
  assert.match(m047,/update public.m047_staff_sessions/);
  assert.match(m049,/grant select,insert,update,delete on public.m049_staff_student_scopes to service_role/);
  assert.match(http,/M093_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M093_SESSION_REVOKED_BEFORE_AUTHORIZED_TRANSACTION_COMMIT/);
  assert.match(http,/M093_SCOPE_REVOKED_BEFORE_AUTHORIZED_TRANSACTION_COMMIT/);
  assert.match(http,/M093_SCOPED_READER_NEVER_ACQUIRED_LOCKS/);
  assert.match(http,/m047_revoke_staff_session/);
  assert.match(http,/method:'DELETE',prefer:'return=representation'/);
  assert.match(http,/M093_ANONYMOUS_HOLD_ALLOWED/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.match(http,/m092_test_audit_count/);
  assert.equal((http.match(/\btest\('/g)||[]).length,3);
});

test('M-093 is isolated after M-092, cannot affect school routes, and is not marked production ready',()=>{
  const at=term=>runner.indexOf(term);
  assert.ok(at("M-092 PASS:")<at('tests/fixtures/m093-concurrent-staff-revocation.sql'));
  assert.ok(at('tests/fixtures/m093-concurrent-staff-revocation.sql')<
    at('tests/m093-concurrent-staff-revocation-postgrest.test.mjs'));
  assert.match(runner,/\$m093Archives\.Trim\(\) -ne '12'/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.doesNotMatch(active,/m093_hold_then_archive|m093_scoped_reader_active/);
  const packageJson=JSON.parse(read('../package.json'));
  assert.match(packageJson.scripts['qa:offline'],
    /tests\/m093-concurrent-staff-revocation-contract\.test\.mjs/);
  assert.match(notes,/belum diuji ulang/i);
  assert.match(notes,/tidak.*Production/i);
});
