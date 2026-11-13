// M-101: fail-closed source check of two real academic writer surfaces.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m101-scoped-academic-writer-cutover.sql');
const http=read('./m101-scoped-academic-writer-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const live=read('../server/api/_lib/adminAcademicData.js');
const schema=read('../supabase/migrations/20261022000400_academic_data_and_attitudes.sql');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-101 restricts direct academic DML in disposable Docker while preserving read and legacy validations',()=>{
  assert.match(sql,/M-101 CI-ONLY/);
  assert.match(sql,/NEVER RUN on school Supabase/);
  assert.match(sql,/revoke insert,update on public\.student_academic_profiles,\s+public\.student_monthly_attitudes from service_role/i);
  assert.match(schema,/grant select, insert, update on table public\.student_academic_profiles, public\.student_monthly_attitudes\s+to service_role;/i);
  assert.match(sql,/has_table_privilege\('service_role',v_table,'INSERT'\)/);
  assert.match(sql,/has_table_privilege\('service_role',v_table,'UPDATE'\)/);
  assert.match(sql,/has_table_privilege\('service_role',v_table,'SELECT'\)/);
  assert.match(sql,/M101_DIRECT_ACADEMIC_DML_STILL_GRANTED/);
  assert.match(sql,/M101_ACADEMIC_SELECT_REMOVED/);
  assert.match(sql,/public\.admin_save_student_academic_profile\(/);
  assert.match(sql,/public\.admin_save_monthly_attitudes\(/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.doesNotMatch(sql,/create or replace function public\.admin_save_/);
  assert.doesNotMatch(live,/m101_guarded_academic_write/);
});

test('M-101 takes staff, epoch, student gate before CAS and durable actor audit',()=>{
  assert.match(sql,/language plpgsql security definer/);
  assert.match(sql,/set search_path=pg_catalog,pg_temp/);
  assert.match(sql,/s\.m047_auth_epoch=t\.auth_epoch/);
  assert.match(sql,/t\.revoked_at is null/);
  assert.match(sql,/g\.student_id=p_student_id/);
  assert.match(sql,/g\.grant_kind='manage'/);
  const order=[
    'for share of t,s,g',
    'select revision into strict v_epoch',
    'perform public.m059_take_student_gate',
    "if p_kind='profile' then",
    'update public.m059_student_write_gates',
    'insert into public.m101_academic_write_audits(',
  ].map(s=>sql.indexOf(s));
  assert.ok(order.every(x=>x>=0)&&order.every((x,i)=>i===0||x>order[i-1]),
    'M101_UNSAFE_CAS_GATE_AND_AUDIT_ORDER');
  assert.match(sql,/if v_result->'success' IS DISTINCT FROM 'true'::jsonb/);
  assert.match(sql,/request_id text primary key/);
  assert.match(sql,/grant select on public.m101_academic_write_audits to service_role/);
  assert.doesNotMatch(sql,/grant insert on public.m101_academic_write_audits to service_role/);
});

test('M-101 HTTP tests direct REST and legacy bypass, stale CAS, grade, scope, rollback and lock',()=>{
  assert.match(http,/M101_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M101_DIRECT_SOURCE_DML_BYPASS/);
  assert.match(http,/M101_LEGACY_RPC_WRITER_BYPASS/);
  assert.match(http,/M101_EXPECTED_PERMISSION_42501/);
  assert.match(http,/VERSION_CONFLICT/);
  assert.match(http,/INVALID_GRADE/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.match(http,/M101_EXPECTED_AUDIT_UNIQUE_23505/);
  assert.match(http,/M101_AUDIT_FAILURE_LEFT_PROFILE_UPDATE/);
  assert.match(http,/M101_AUDIT_FAILURE_LEFT_GATE_REVISION/);
  assert.match(http,/M101_ACADEMIC_WRITER_BYPASSED_STUDENT_GATE/);
  assert.doesNotMatch(http,/\banon\.body\b/,
    'M101_STALE_UNDECLARED_ANON_ASSERTION');
  assert.match(http,/const denied=await rpc\('m101_guarded_academic_write'/);
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
});

test('M-101 runs last and keeps ten source surfaces and 14 release gates false',()=>{
  assert.ok(runner.indexOf('M-100 PASS:')<
    runner.indexOf('tests/fixtures/m101-scoped-academic-writer-cutover.sql'));
  assert.ok(runner.indexOf('tests/fixtures/m101-scoped-academic-writer-cutover.sql')<
    runner.indexOf('tests/m101-scoped-academic-writer-postgrest.test.mjs'));
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.surfaceGates.length,10);
  for(const id of ['academic_profile','monthly_attitudes']){
    const v=gates.surfaceGates.find(x=>x.id===id);
    assert.ok(v&&v.productionApproved===false&&v.coordinatedOnLiveEndpoints===false);
  }
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m101-scoped-academic-writer-contract.test.mjs'));
  assert.match(read('../docs/counselor-reports/m101-academic-writer-cutover.md'),
    /belum PASS penuh di Docker/i);
});
