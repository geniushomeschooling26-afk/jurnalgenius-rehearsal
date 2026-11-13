// M-104 offline source contract. All privileged SQL remains Docker-only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m104-scoped-journal-writer-cutover.sql');
const http=read('./m104-scoped-journal-writer-postgrest.test.mjs');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const live=read('../server/api/journals.js');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-104 denies direct journal DML and both old definer RPCs only in Docker',()=>{
  assert.match(sql,/M-104 CI-ONLY/);
  assert.match(sql,/NEVER RUN ON SCHOOL SUPABASE/);
  assert.match(sql,/postgres SECURITY DEFINER is TEST-ONLY/);
  assert.match(sql,/revoke insert,update,delete on table public\.journals,public\.journal_students\s+from service_role/i);
  for(const name of ['create_journal_from_payload','update_journal_from_payload'])
    assert.ok(sql.includes('revoke execute on function public.'+name));
  assert.match(sql,/has_function_privilege\('service_role'/);
  assert.match(sql,/M104_DIRECT_JOURNAL_DML_STILL_GRANTED/);
  assert.match(sql,/M104_LEGACY_JOURNAL_RPC_STILL_EXECUTABLE/);
  assert.match(sql,/grant select on public\.m104_journal_write_audits to service_role/);
  assert.doesNotMatch(sql,/grant insert on public\.m104_journal_write_audits to service_role/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.ok(sql.includes("     or coalesce(p_payload->>'tanggal','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'"),
    'M104_DATE_EXPRESSION_NOT_TERMINATED');
  assert.equal((sql.match(/create function public[.]m104_guarded_journal_write/g)||[]).length,1,
    'M104_DUPLICATE_FUNCTION_BODY');
  assert.equal((sql.match(/^commit;$/gm)||[]).length,1,
    'M104_DUPLICATE_SQL_COMMIT');
  assert.equal((sql.match(/^notify pgrst,/gm)||[]).length,1,
    'M104_DUPLICATE_SQL_NOTIFY');
  assert.ok(sql.trimEnd().endsWith("notify pgrst,'reload schema';"),
    'M104_TRAILING_SQL_AFTER_TERMINATOR');
  assert.doesNotMatch(live,/m104_guarded_journal_write/);
});

test('M-104 locks staff then master epoch, session identity, old-new members and audit',()=>{
  const tokens=[
    'for share of t,s',
    'select revision into strict v_epoch',
    'pg_catalog.pg_advisory_xact_lock',
    'where j.session_key=v_original_key for update',
    'from public.journal_students js where js.journal_id=v_journal_id',
    "for v_s in select value from jsonb_array_elements(p_payload->'siswa')",
    'from unnest(v_old_ids||v_new_ids) x(id)',
    "and g.grant_kind='manage' for share;",
    'perform public.m059_take_student_gate',
    'if v_current_revision<>p_expected_revision then',
    'v_result:=public.update_journal_from_payload(p_payload)',
    'update public.m059_student_write_gates',
    'insert into public.m104_journal_write_audits(',
  ].map(x=>sql.indexOf(x));
  assert.ok(tokens.every(x=>x>=0)&&tokens.every((x,i)=>i===0||x>tokens[i-1]),
    'M104_UNSAFE_JOURNAL_MEMBERSHIP_LOCK_ORDER '+tokens);
  assert.match(sql,/v_old_month:=date_trunc\('month',v_old_date\)::date/);
  assert.match(sql,/v_new_month:=date_trunc\('month',v_new_date\)::date/);
  assert.match(sql,/and g\.grant_kind='manage'/);
  assert.match(sql,/if v_current_revision<>p_expected_revision then/);
  assert.match(sql,/M104_MEMBERSHIP_DRIFT/);
  assert.match(sql,/request_id text primary key/);
});

test('M-104 HTTP negative, CAS, audit rollback, removed member lock, independent C',()=>{
  assert.match(http,/M104_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M104_DIRECT_JOURNAL_DML_BYPASS/);
  assert.match(http,/M104_LEGACY_JOURNAL_RPC_BYPASS/);
  assert.match(http,/M104_ANON_WRITER_BYPASS/);
  assert.match(http,/STAFF_SCOPE_DENIED/);
  assert.match(http,/VERSION_CONFLICT/);
  assert.match(http,/M104_EXPECTED_23505/);
  assert.match(http,/M104_FAILED_AUDIT_LEFT_GATE_REVISION/);
  assert.match(http,/M104_REPLACE_BYPASSED_REMOVED_STUDENT_GATE/);
  assert.match(http,/M104_UNRELATED_C_BLOCKED_BY_B_GATE/);
  assert.match(http,/M104_SCHEMA_CACHE_NOT_READY/);
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
});

test('M-104 runner executes last, keeps source routes and all release gates blocked',()=>{
  const a=runner.indexOf("Write-Host 'M-103 PASS:");
  const b=runner.indexOf('tests/fixtures/m104-scoped-journal-writer-cutover.sql',a);
  const c=runner.indexOf('tests/m104-scoped-journal-writer-postgrest.test.mjs',a);
  assert.ok(a>=0&&b>a&&c>b,'M104_PREMATURE_OR_MISSING_DOCKER_CUTOVER');
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/M-104 PASS: scoped journal create and replace, deny bypass, atomic rollback/);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  for(const id of ['journal_create','journal_replace']){
    const g=gates.surfaceGates.find(x=>x.id===id);
    assert.ok(g);
    for(const k of ['noDirectWriteBypassProven','coordinatedOnLiveEndpoints',
      'sameTransactionAuthorizationProvenLive','actorAuditAndRollbackProvenLive',
      'productionApproved'])assert.equal(g[k],false,id+': '+k);
  }
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(v=>v===false).length,14);
  assert.match(read('../docs/counselor-reports/m104-scoped-journal-writer-cutover.md'),
    /Production tetap BLOCKED/);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m104-scoped-journal-writer-contract.test.mjs'));
});
