// M-105 offline contract: private synthetic identity/session/scope isolation.
// Ensures live school routes are untouched and the Docker-only boundary stays last.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m105-private-staff-scope-privileges.sql');
const http=read('./m105-private-staff-scope-postgrest.test.mjs');
const m104=read('./fixtures/m104-scoped-journal-writer-cutover.sql');
const m042=read('./fixtures/m042-staff-audit-prototype.sql');
const m047=read('./fixtures/m047-staff-sessions.sql');
const m049=read('./fixtures/m049-scoped-object-atomic-audit.sql');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const packageJson=JSON.parse(read('../package.json'));
const live=read('../server/api/journals.js');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-105 closes all three prior directly writable/visible synthetic staff tables',()=>{
  assert.match(m042,/grant select,insert,update on m042_audit_prototype\.staff_identities to service_role/);
  assert.match(m047,/grant select,insert,update\(revoked_at\) on public\.m047_staff_sessions to service_role/);
  assert.match(m049,/grant select,insert,update,delete on public\.m049_staff_student_scopes to service_role/);
  for(const table of [
    'm042_audit_prototype.staff_identities',
    'public.m047_staff_sessions',
    'public.m049_staff_student_scopes'
  ]){
    assert.ok(sql.includes('revoke all on table '+table+' from service_role;'),
      'M105_STAFF_TABLE_NOT_PRIVATE '+table);
  }
  assert.match(sql,/M105_STAFF_BOUNDARY_DML_REMAINS/);
  assert.match(sql,/revoke update\(revoked_at\) on table public\.m047_staff_sessions\s+from service_role/i);
  assert.match(sql,/has_any_column_privilege\('service_role'/);
  assert.match(sql,/M105_STAFF_SESSION_COLUMN_UPDATE_REMAINS/);
  assert.match(sql,/has_table_privilege\('service_role'/);
  assert.match(sql,/public\.m104_guarded_journal_write\(text,text,jsonb,integer,text\)/);
  assert.match(sql,/M105_GUARDED_JOURNAL_RPC_REVOKED/);
  assert.match(sql,/M105_JOURNAL_AUDIT_READ_REMOVED/);
  assert.doesNotMatch(sql,/grant (?:all|select|insert|update|delete) on (?:table )?(?:public\.m047_staff_sessions|public\.m049_staff_student_scopes|m042_audit_prototype\.staff_identities)/i);
});

test('M-105 revokes exposed helper RPCs and has HTTP negative/positive controls',()=>{
  for(const name of [
    'm047_issue_staff_session',
    'm047_resolve_staff_session',
    'm047_revoke_staff_session',
    'm047_revoke_all_staff_sessions',
    'm049_authorize_scoped_object',
    'm049_get_synthetic_student_note',
    'm049_save_synthetic_student_note'
  ])assert.ok(sql.includes('revoke execute on function public.'+name),
    'M105_UNREVOKED_HELPER '+name);
  assert.match(sql,/M105_LEGACY_STAFF_HELPER_EXECUTE_REMAINS/);
  assert.match(sql,/NEVER.*school Supabase/i);
  assert.match(http,/M105_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M105_DIRECT_IDENTITY_OR_SCOPE_BYPASS/);
  assert.match(http,/M105_STAFF_RPC_PRIVILEGE_CACHE_NOT_READY/);
  assert.match(http,/m105-scope-denied-d/);
  assert.match(http,/m105-authorized-c/);
  assert.match(http,/m105-auditor-denied/);
  assert.match(m104,/for share of t,s/);
  assert.match(m104,/and g\.grant_kind='manage' for share/);
  assert.equal((http.match(/^test\('/gm)||[]).length,3);
});

test('M-105 executes only after M-104 HTTP and keeps all production gates closed',()=>{
  const endM104=runner.indexOf("Write-Host 'M-104 PASS:");
  const sqlLoad=runner.indexOf('tests/fixtures/m105-private-staff-scope-privileges.sql',endM104);
  const httpLoad=runner.indexOf('tests/m105-private-staff-scope-postgrest.test.mjs',endM104);
  assert.ok(endM104>=0&&sqlLoad>endM104&&httpLoad>sqlLoad,
    'M105_PREMATURE_OR_MISSING_DOCKER_INSTALL');
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/M-105 PASS: private synthetic staff\/session\/scope privileges; guarded journal retained/);
  assert.doesNotMatch(live,/m105|m104_guarded_journal_write/i);
  assert.equal(packageJson.scripts['qa:offline'].includes(
    'tests/m105-private-staff-scope-contract.test.mjs'),true);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  assert.equal(gates.surfaceGates.every(x=>x.productionApproved===false),true);
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(v=>v===false).length,14);
  assert.match(read('../docs/counselor-reports/m105-private-staff-scope-boundary.md'),/Production tetap BLOCKED/);
});
