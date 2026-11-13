// M-096 offline safety gates. Live API / school Supabase must remain untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m096-student-writer-privilege-cutover.sql');
const http=read('./m096-student-writer-privileges-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const m080=read('./m080-scoped-gate-postgrest.test.mjs');
const m047=read('./fixtures/m047-staff-sessions.sql');
const m095=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const m090=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-096 revokes direct student UPDATE only in Docker; test-only RPC still requires staff and gate',()=>{
  assert.match(sql,/M-096 CI-ONLY/);
  assert.match(sql,/NEVER INSTALL in school Supabase/);
  assert.match(sql,/revoke update on table public\.students from service_role;/i);
  assert.match(sql,/security definer/i);
  assert.match(sql,/set search_path=pg_catalog,pg_temp/i);
  assert.match(sql,/m047_issue_staff_session/);
  assert.ok(m047.includes("p_session_digest !~ '^[a-f0-9]{64}$'"),
    'M096_M047_DIGEST_CONTRACT_DRIFT');
  assert.match(sql,/repeat\('9',64\)/);
  assert.doesNotMatch(sql,/repeat\('g',64\)/);
  assert.match(sql,/M096_SYNTHETIC_SESSION_ISSUANCE_FAILED/);
  assert.match(http,/sessionG='9'\.repeat\(64\)/);
  assert.match(http,/M096_SYNTHETIC_ADMIN_SESSION_NOT_RESOLVED/);
  assert.match(sql,/from public\.m047_staff_sessions t/);
  assert.match(sql,/join m042_audit_prototype\.staff_identities s/);
  assert.match(sql,/join public\.m049_staff_student_scopes g/);
  assert.match(sql,/s\.m047_auth_epoch=t\.auth_epoch/);
  assert.match(sql,/t\.revoked_at is null/);
  assert.match(sql,/g\.student_id=p_student_id/);
  assert.match(sql,/g\.grant_kind='manage'/);
  assert.match(sql,/for share of t,s,g/);
  // Match SQL statements in order without fragile literal newline escapes.
  const writerBody=sql.slice(sql.indexOf('create function public.m096_guarded_student_rename'));
  assert.match(writerBody,
    /select revision into strict v_epoch[\s\S]*?perform public\.m059_take_student_gate[\s\S]*?select name into strict v_old[\s\S]*?update public\.students\s+set[\s\S]*?update public\.m059_student_write_gates[\s\S]*?insert into public\.m096_student_write_audits\s*\(/i,
    'M096_UNSAFE_EPOCH_STUDENT_GATE_AUDIT_ORDER');
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
});

test('M-096 proves prior direct PATCH bypass is rejected and audit collision atomically rolls back',()=>{
  assert.match(m080,/M080_DIRECT_BYPASS/);
  assert.match(m080,/direct PATCH bypasses it/);
  assert.match(http,/M096_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M096_DIRECT_REST_PATCH_BYPASS/);
  assert.match(http,/M096_WRITER_BYPASSED_HELD_STUDENT_GATE/);
  assert.match(http,/M096_WRITER_NOT_BLOCKED_BY_GATE/);
  assert.match(http,/m080_hold_student_gate/);
  assert.match(http,/m080_gate_holder_active/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.match(http,/M096_ANONYMOUS_WRITE_ALLOWED/);
  assert.match(http,/M096_EXPECTED_UNIQUE_CONSTRAINT_23505/);
  assert.match(http,/M096_AUDIT_FAILURE_DID_NOT_ROLLBACK_STUDENT_UPDATE/);
  assert.match(http,/M096_AUDIT_FAILURE_DID_NOT_ROLLBACK_GATE_REVISION/);
  assert.match(sql,/request_id text primary key/);
  assert.match(sql,/grant select on public\.m096_student_write_audits to service_role/);
  assert.equal((http.match(/\btest\('/g)||[]).length,4);
});

test('M-096 runs after prior negative controls and never claims all ten writers ready',()=>{
  assert.ok(runner.indexOf('M-094 PASS:')<
    runner.indexOf('tests/fixtures/m096-student-writer-privilege-cutover.sql'));
  assert.ok(runner.indexOf('tests/fixtures/m096-student-writer-privilege-cutover.sql')<
    runner.indexOf('tests/m096-student-writer-privileges-postgrest.test.mjs'));
  assert.match(runner,/\$m096Archives\.Trim\(\) -ne '13'/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.equal(m095.productionReady,false);
  assert.equal(m095.activateWriters,false);
  assert.equal(m095.surfaceGates.length,10);
  assert.ok(m095.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(m090.productionReady,false);
  assert.ok(Object.values(m090.releaseGates).every(x=>x===false));
  const active=read('../server/api/_lib/adminStudents.js');
  assert.doesNotMatch(active,/m096_guarded_student_rename/);
  const packageJson=JSON.parse(read('../package.json'));
  assert.ok(packageJson.scripts['qa:offline'].includes(
    'tests/m096-student-writer-contract.test.mjs'));
  const docs=read('../docs/counselor-reports/m096-student-writer-privilege-cutover.md');
  assert.match(docs,/belum diuji ulang pada Docker/i);
  assert.match(docs,/tidak.*Production/i);
});
