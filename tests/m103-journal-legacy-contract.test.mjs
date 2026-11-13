// M-103 offline guard: HTTP legacy journal baseline must not be mistaken for a secure cutover.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const http=read('./m103-journal-legacy-postgrest.test.mjs');
const create=read('../supabase/migrations/20260810000200_create_journal_rpc.sql');
const replace=read('../supabase/migrations/20260810000300_update_journal_rpc.sql');
const core=read('../supabase/migrations/20260810000100_core_schema.sql');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-103 loads real legacy journal RPCs only after M-101, in isolated Docker',()=>{
  const marker=runner.indexOf("Write-Host 'M-101 PASS:");
  const createMigration=runner.indexOf("'supabase/migrations/20260810000200_create_journal_rpc.sql'",marker);
  const replaceMigration=runner.indexOf("'supabase/migrations/20260810000300_update_journal_rpc.sql'",marker);
  const newTest=runner.indexOf('tests/m103-journal-legacy-postgrest.test.mjs',marker);
  assert.ok(marker>=0&&createMigration>marker&&replaceMigration>createMigration
    &&newTest>replaceMigration,'M103_UNSAFE_OR_MISSING_INSTALL_ORDER');
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/M-103 PASS: legacy journal RPC and direct membership bypass confirmed/);
  assert.doesNotMatch(runner.slice(0,marker),/20260810000200_create_journal_rpc.sql|20260810000300_update_journal_rpc.sql/);
});

test('M-103 tests both legacy definer RPCs and real service_role direct DML bypass',()=>{
  for(const [sql,name] of [[create,'create_journal_from_payload'],[replace,'update_journal_from_payload']]){
    assert.match(sql,/security definer/i);
    assert.ok(sql.includes('grant execute on function public.'+name));
    assert.doesNotMatch(sql,/m059_take_student_gate|m082_master_epoch/i);
  }
  assert.match(core,/grant select, insert, update, delete on table public.teachers, public.subjects,\s*public.students, public.journals, public.journal_students to service_role;/i);
  assert.match(http,/M103_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  // These labels change in M-082 / M-096; don't regress to hard-coded
  // fixture names after the preceding HTTP suites mutate the same DB.
  assert.match(http,/M103_SYNTHETIC_MASTER_MISSING/);
  assert.match(http,/M103_SYNTHETIC_MASTER_INACTIVE/);
  assert.match(http,/createPayload\.kakakPengajar=teacher\[0\]\.name/);
  assert.match(http,/replacement\.kakakPengajar=teacher\[0\]\.name/);
  assert.match(http,/createPayload\.mataPelajaran=subject\[0\]\.name/);
  assert.match(http,/pupil\.id=record\.code/);
  assert.match(http,/pupil\.kategori=record\.category/);
  assert.match(http,/M103_DIRECT_JOURNAL_PATCH_SHOULD_BE_ALLOWED_IN_LEGACY/);
  assert.match(http,/M103_DIRECT_CHILD_DELETE_SHOULD_BE_ALLOWED/);
  assert.match(http,/M103_DIRECT_CHILD_POST_SHOULD_BE_ALLOWED/);
  assert.match(http,/M103_DIRECT_REST_DID_NOT_USE_STUDENT_GATES/);
  assert.match(http,/M103_REPLACE_UNEXPECTEDLY_COORDINATED_OLD_NEW_MEMBERS/);
  assert.match(http,/DUPLICATE_SESSION/);
  assert.match(http,/JOURNAL_NOT_FOUND/);
  assert.match(http,/INVALID_ATTENDANCE/);
  assert.equal((http.match(/^test\('/gm)||[]).length,5);
});

test('M-103 cannot mark journal cutover or any production gate as ready',()=>{
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  for(const id of ['journal_create','journal_replace']){
    const row=gates.surfaceGates.find(x=>x.id===id);
    assert.ok(row);
    for(const key of ['noDirectWriteBypassProven','coordinatedOnLiveEndpoints',
      'sameTransactionAuthorizationProvenLive','actorAuditAndRollbackProvenLive',
      'productionApproved'])assert.equal(row[key],false);
  }
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(v=>v===false).length,14);
  assert.match(read('../docs/counselor-reports/m103-journal-legacy-http-baseline.md'),/Production tetap BLOCKED/);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m103-journal-legacy-contract.test.mjs'));
});
