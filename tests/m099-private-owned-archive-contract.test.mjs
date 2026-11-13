// M-099: source-only checks of private owner / test-only DB archive pilot.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m099-private-owned-archive-pilot.sql');
const http=read('./m099-private-owned-archive-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const m090=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
const m095=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));

test('M-099 uses non-superuser, non-BYPASSRLS function owner and private FORCE-RLS tables',()=>{
  assert.match(sql,/M-099 Docker-only pilot/);
  assert.match(sql,/MUST NEVER be\s+installed in a school/);
  assert.match(sql,/create role m099_pilot_owner nologin nosuperuser nocreatedb nocreaterole\s+noinherit nobypassrls;/i);
  assert.match(sql,/create schema m099_archive_pilot authorization m099_pilot_owner;/i);
  assert.match(sql,/set local role m099_pilot_owner;/i);
  assert.match(sql,/reset role;/i);
  assert.equal((sql.match(/force row level security;/gi)||[]).length,5);
  assert.equal((sql.match(/enable row level security;/gi)||[]).length,5);
  assert.match(sql,/create function m099_archive_pilot.archive_student_source\(/);
  assert.match(sql,/returns jsonb language plpgsql security definer\s+set search_path=pg_catalog,pg_temp/);
  assert.match(sql,/create function public.m099_pilot_archive\(/);
  assert.match(sql,/'functionOwner'/);
  assert.match(sql,/'functionIsDefiner'/);
  assert.match(http,/functionOwner:'m099_pilot_owner'/);
  assert.match(http,/functionIsDefiner:true/);
  assert.match(sql,/returns jsonb language sql security invoker\s+set search_path=pg_catalog,pg_temp/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.doesNotMatch(sql,/grant\s+(?:select|insert|update|delete)\s+on\s+public\.students\s+to\s+m099_pilot_owner/i);
});

test('M-099 derives minimal source/hash inside SQL, holds exact grants and atomically writes audit',()=>{
  const body=sql.slice(sql.indexOf('create function m099_archive_pilot.archive_student_source('));
  assert.match(body,/for share of s,g/);
  assert.match(body,/from m099_archive_pilot.source_students\s+where student_id=p_student_id for share/);
  assert.match(body,/jsonb_build_object\(\s*'reportType','internal_preview'/);
  assert.match(body,/extensions\.digest\(/);
  assert.match(body,/insert into m099_archive_pilot.draft_proofs/);
  assert.match(body,/insert into m099_archive_pilot.actor_audits/);
  assert.ok(body.indexOf('insert into m099_archive_pilot.draft_proofs')<
    body.indexOf('insert into m099_archive_pilot.actor_audits'));
  assert.ok(!body.includes('p_snapshot jsonb')&&!body.includes('p_hash text'));
  assert.match(sql,/revoke all on function public.m099_pilot_archive\(/);
  assert.match(sql,/revoke all on function m099_archive_pilot.archive_student_source\(/);
  assert.match(sql,/to service_role;/);
  assert.match(sql,/canReadRealStudents/);
  assert.match(sql,/canWriteRealArchives/);
  assert.match(sql,/canWriteRealStudents/);
});

test('M-099 has HTTP denial, rollback, and strict end-of-run isolation without release claims',()=>{
  assert.equal((http.match(/^test\('/gm)||[]).length,3);
  assert.match(http,/M099_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M099_PILOT_ROLE_HAS_UNNEEDED_SCHOOL_PRIVILEGES/);
  assert.match(http,/M099_CALLER_SNAPSHOT_PARAMETER_ACCEPTED/);
  assert.match(http,/M099_ANONYMOUS_ARCHIVE_ALLOWED/);
  assert.match(http,/M099_EXPECTED_UNIQUE_AUDIT_23505/);
  assert.match(http,/M099_FAILED_AUDIT_LEFT_ORPHAN_PRIVATE_ARCHIVE/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.ok(runner.indexOf('M-097 PASS:')<
    runner.indexOf('tests/fixtures/m099-private-owned-archive-pilot.sql'));
  assert.ok(runner.indexOf('tests/fixtures/m099-private-owned-archive-pilot.sql')<
    runner.indexOf('tests/m099-private-owned-archive-postgrest.test.mjs'));
  assert.match(runner,/\$m099Archives\.Trim\(\) -ne '13'/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--mount|--publish|--volume)\b/);
  assert.equal(m090.productionReady,false);
  assert.ok(Object.values(m090.releaseGates).every(v=>v===false));
  assert.equal(m095.productionReady,false);
  assert.ok(m095.surfaceGates.every(x=>x.productionApproved===false));
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m099-private-owned-archive-contract.test.mjs'));
  assert.match(read('../docs/counselor-reports/m099-private-owner-archive-pilot.md'),
    /belum diuji pada PostgreSQL Docker/i);
});
