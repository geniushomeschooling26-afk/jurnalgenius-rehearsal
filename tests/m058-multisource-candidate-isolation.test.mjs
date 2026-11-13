import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const fixture=readFileSync(new URL('./fixtures/m058-multisource-atomic-snapshot.sql',import.meta.url),'utf8');
const smoke=readFileSync(new URL('./m058-atomic-snapshot-smoke.sql',import.meta.url),'utf8');
test('M-058 multisource RPC remains disposable CI-only, no deployed migrations',()=>{
  assert.match(fixture,/CI-ONLY/);
  assert.match(fixture,/NOT A SUPABASE MIGRATION/);
  assert.match(fixture,/lock table public\.students/i);
  assert.match(fixture,/public\.journal_students/i);
  assert.match(fixture,/public\.student_monthly_attitudes/i);
  assert.match(fixture,/public\.counselor_reports/i);
  assert.match(fixture,/return jsonb_build_object\('success',true,'status','created'/);
  assert.match(fixture,/v_saved\.snapshot_data<>p_snapshot/);
  assert.match(fixture,/revoke all on function public\.m058_multisource_archive_candidate/);
  assert.match(fixture,/grant execute on function public\.m058_multisource_archive_candidate/);
  assert.match(smoke,/rollback;/i);
  assert.match(smoke,/M058_RPC_GRANT_LEAK/);
  assert.match(smoke,/M058_MISSING_KEY_ACCEPTED/);
  assert.match(smoke,/M058_NULL_KEY_ACCEPTED/);
  for(const field of ['reportType','finalized','issuable','activityTruncated']){
    assert.match(fixture,new RegExp("p_snapshot->'"+field+"' IS DISTINCT FROM"));
  }
  for(const field of ['profile','attitudes','activities','journalEntryCounts',
    'missing','warnings']){
    assert.match(fixture,new RegExp("jsonb_typeof\\(p_snapshot->'"+field+"'\\) IS DISTINCT FROM"));
  }
  assert.match(fixture,/not \(p_snapshot \? 'counselor'\)/);
  assert.match(fixture,/p_snapshot->'issuable' IS DISTINCT FROM 'false'::jsonb/);
  assert.match(fixture,/p_snapshot->'finalized' IS DISTINCT FROM 'false'::jsonb/);
  assert.match(fixture,/journalEntryCount'\) IS DISTINCT FROM 'number'/);
  assert.match(fixture,/profile'->'version'\) IS DISTINCT FROM 'number'/);
  assert.match(fixture,/attitudes'->'version'\) IS DISTINCT FROM 'number'/);
  assert.match(smoke,/M064_STRING_FALSE_ACCEPTED/);
  assert.match(smoke,/M064_STRING_VERSION_ACCEPTED/);
  assert.match(smoke,/M064_STRING_ACTIVITY_COUNT_ACCEPTED/);
  assert.match(fixture,/M-065: shape-only restrictions/);
  // M-073: '-' must remove keys from extracted JSONB, not the text path.
  for (const field of ['profile','attitudes','counselor']) {
    assert.ok(fixture.includes("(p_snapshot->'"+field+"') - array["),
      'M-073 extracted JSONB must be parenthesized: '+field);
    assert.ok(!fixture.includes("(p_snapshot->'"+field+"' - array["),
      'M-073 ambiguous SQL JSONB precedence regression: '+field);
  }
  assert.match(smoke,/M073_EXTRA_COUNSELOR_KEY_ACCEPTED/);
  assert.match(fixture,/jsonb_array_elements\(p_snapshot->'warnings'\)/);
  assert.match(fixture,/jsonb_array_elements\(p_snapshot->'missing'\)/);
  for(const label of ['M065_UNKNOWN_ROOT_METADATA_ACCEPTED',
    'M065_EXTRA_NESTED_KEY_ACCEPTED','M065_NON_STRING_WARNING_ACCEPTED',
    'M065_NON_STRING_MISSING_ACCEPTED','M065_OVERSIZED_WARNING_ACCEPTED',
    'M065_TOO_MANY_MISSING_ACCEPTED']){
    assert.ok(smoke.includes(label),label);
  }
  for(const path of [
    '../server/api/_lib/studentReportDraftArchives.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/report-draft-archives/[id].js',
    '../server/api/admin/report-draft-archives/[id]/export.js',
  ]){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/m058_multisource_archive_candidate/,
      'M-058 CI SQL must not be connected to a live handler');
  }
});
test('M-058 global source-table locks are explicitly a production blocker',()=>{
  for(const table of [
    'public.students','public.student_academic_profiles',
    'public.student_monthly_attitudes','public.counselor_reports',
    'public.journals','public.journal_students','public.teachers','public.subjects',
  ])assert.ok(fixture.includes(table),'missing '+table);
  assert.match(fixture,/in share mode;/i);
  assert.match(fixture,/unacceptable for Production/i);
  assert.match(fixture,/TOO_MANY_ACTIVITIES/);
  assert.match(fixture,/JOURNALS_CHANGED/);
  assert.match(fixture,/PROFILE_CHANGED/);
  assert.match(fixture,/ATTITUDES_CHANGED/);
});


test('M-074 positive archive smoke remains synthetic, rollback-only, and offline',()=>{
  const positive=readFileSync(new URL('./m074-valid-archive-idempotency-smoke.sql',import.meta.url),'utf8');
  const runner=readFileSync(new URL('../scripts/m072-local-postgres-smoke.ps1',import.meta.url),'utf8');
  for (const marker of [
    'M074_VALID_ARCHIVE_CREATE_FAILED',
    'M074_ARCHIVE_IDEMPOTENCY_FAILED',
    'M074_STALE_STUDENT_ACCEPTED',
    'M074_HASH_COLLISION_WAS_ACCEPTED',
    'M074_DUPLICATE_OR_ALTERED_ARCHIVE',
    'M074_ARCHIVE_COUNT_AFTER_REJECTIONS',
  ]) assert.ok(positive.includes(marker),'missing positive SQL check: '+marker);
  assert.match(positive,/set local role service_role/i);
  assert.match(positive,/reset role;\s*rollback;\s*$/i);
  assert.match(runner,/--network none/);
  assert.match(runner,/tests\/m074-valid-archive-idempotency-smoke\.sql/);
  assert.doesNotMatch(positive,/\b(?:create|alter)\s+function\b/i);
});


test('M-075 local PostgreSQL readiness waits for final PID 1 plus SQL query',()=>{
  const runner=readFileSync(new URL('../scripts/m072-local-postgres-smoke.ps1',import.meta.url),'utf8');
  assert.match(runner,/cat \/proc\/1\/comm/);
  assert.match(runner,/\$pidOne\.Trim\(\) -eq 'postgres'/);
  assert.match(runner,/psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -t -A -c 'SELECT 1'/);
  assert.match(runner,/\$probe\.Trim\(\) -eq '1'/);
  assert.doesNotMatch(runner,/docker exec \$container pg_isready/);
  assert.match(runner,/--network none/);
  assert.match(runner,/docker rm -f \$container/);
});


test('M-076 submitted counselor and journal smoke remains synthetic, rollback-only',()=>{
  const positive=readFileSync(new URL('./m076-submitted-counselor-activities-smoke.sql',import.meta.url),'utf8');
  const runner=readFileSync(new URL('../scripts/m072-local-postgres-smoke.ps1',import.meta.url),'utf8');
  for(const label of [
    'M076_SUBMITTED_COUNSELOR_ARCHIVE_FAILED',
    'M076_SUBMITTED_ARCHIVE_REUSE_FAILED',
    'M076_STALE_COUNSELOR_ACCEPTED',
    'M076_STALE_JOURNAL_ACCEPTED',
    'M076_STALE_PROFILE_ACCEPTED',
    'M076_STALE_ATTITUDES_ACCEPTED',
    'M076_UNEXPECTED_ARCHIVE_COUNT',
  ]) assert.ok(positive.includes(label),'missing SQL assertion: '+label);
  assert.match(positive,/'status','submitted'/);
  assert.match(positive,/set local role service_role/i);
  assert.match(positive,/reset role;\s*rollback;\s*$/i);
  assert.match(runner,/tests\/m076-submitted-counselor-activities-smoke\.sql/);
  assert.match(runner,/--network none/);
  assert.doesNotMatch(positive,/\b(?:create|alter)\s+function\b/i);
});


test('M-077 Docker HTTP smoke remains internal, disposable and authorization-focused',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m077-internal-postgrest-http.test.mjs',import.meta.url),'utf8');
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/--network \$network --network-alias m077-pg/);
  assert.match(runner,/--network \$network --network-alias m077-rest/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.match(runner,/postgrest\/postgrest:v12\.2\.8/);
  assert.match(http,/M077_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/http:\/\/m077-rest:3001/);
  assert.match(http,/anonymous, authenticated, invalid JWT cannot read private records/);
  assert.match(http,/counselor submitted via RPC without academic admin verification/);
});


test('M-078 missing Docker image is detected without stderr exception on Windows PowerShell',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  assert.match(runner,/\$localImage = & docker image ls --quiet \$img/);
  assert.match(runner,/Check "List image \$img"/);
  assert.match(runner,/if\(-not \$localImage\)\{/);
  assert.match(runner,/& docker pull \$img/);
  assert.doesNotMatch(runner,/docker image inspect \$img/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
});


test('M-079 concurrency HTTP smoke is CI-only, internal, with anon-denied writer',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const source=readFileSync(new URL('./m079-postgrest-concurrency.test.mjs',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m079-http-concurrency.sql',import.meta.url),'utf8');
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/tests\/fixtures\/m079-http-concurrency\.sql/);
  assert.match(runner,/tests\/m079-postgrest-concurrency\.test\.mjs/);
  assert.match(source,/M079_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(source,/M079_STALE_ARCHIVE_DID_NOT_WAIT/);
  assert.match(source,/M079_PHANTOM_LOCK_NOT_OBSERVED/);
  assert.match(source,/M079_ANON_RPC_EXPOSED/);
  assert.match(sql,/LOCAL TEST FIXTURE ONLY/);
  assert.match(sql,/pg_sleep\(4\)/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.doesNotMatch(runner,/(?:--publish|--volume|--mount)\b/);
});


test('M-080 scoped cooperative gate is test-only and exposes direct-write bypass',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const source=readFileSync(new URL('./m080-scoped-gate-postgrest.test.mjs',import.meta.url),'utf8');
  const fixture=readFileSync(new URL('./fixtures/m080-scoped-gate-http.sql',import.meta.url),'utf8');
  const gate=readFileSync(new URL('./fixtures/m059-student-write-gates.sql',import.meta.url),'utf8');
  for(const name of ['m059-student-write-gates.sql','m080-scoped-gate-http.sql'])
    assert.ok(runner.includes("'tests/fixtures/"+name+"'"),'fixture load order: '+name);
  assert.ok(runner.indexOf('m059-student-write-gates.sql')<
    runner.indexOf('m080-scoped-gate-http.sql'));
  assert.match(runner,/tests\/m080-scoped-gate-postgrest\.test\.mjs/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--volume|--mount)\b/);
  assert.match(source,/M080_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(source,/M080_STUDENT_A_WAS_NOT_BLOCKED/);
  assert.match(source,/M080_DIRECT_BYPASS/);
  assert.match(source,/M080_ANON_SCOPE_RPC_ALLOWED/);
  assert.match(source,/M080_B_UNBLOCKED/);
  assert.match(fixture,/TEST-ONLY, NEVER MIGRATE OR DEPLOY/);
  assert.match(fixture,/pg_sleep\(4\)/);
  assert.match(fixture,/revoke all on function public\.m080_hold_student_gate/);
  assert.match(fixture,/from public,anon,authenticated/);
  assert.match(gate,/CI-only PER-STUDENT gate prototype/i);
});


test('M-082 epoch+student coordination stays test-only without global SHARE table locks',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m082-scoped-epoch-locks.sql',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m082-epoch-student-lock-postgrest.test.mjs',import.meta.url),'utf8');
  assert.match(sql,/CI-ONLY scoped transaction-lock experiment/);
  // Match executable SQL statements, not '-- No LOCK TABLE' comments.
  // Line anchors work with both Windows CRLF and Unix LF fixtures.
  const tableLockStatement=/^[ \t]*LOCK[ \t]+TABLE\b/im;
  assert.doesNotMatch('-- No LOCK TABLE;\r\n',tableLockStatement);
  assert.match('LOCK TABLE public.students IN SHARE MODE;',tableLockStatement);
  assert.doesNotMatch(sql,tableLockStatement);
  assert.doesNotMatch(sql,/\bin share mode\b/i);
  assert.doesNotMatch(sql,/m058_multisource_archive_candidate/);
  assert.match(sql,/from public\.m082_master_epoch[\s\S]*?for share/i);
  assert.match(sql,/perform public\.m059_take_student_gate\(p_student_id\)/);
  assert.match(sql,/update public\.m082_master_epoch set revision=revision\+1/);
  assert.match(sql,/revoke all on function public\.m082_read_hold/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.match(http,/M082_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M082_A_COOPERATIVE_WRITER_NOT_BLOCKED/);
  assert.match(http,/M082_MASTER_RENAME_BYPASSED_EPOCH/);
  assert.match(http,/M082_MASTER_BYPASS/);
  assert.match(http,/M082_ANON_SCOPED_ACCESS_ALLOWED/);
  assert.match(runner,/tests\/fixtures\/m082-scoped-epoch-locks\.sql/);
  assert.match(runner,/tests\/m082-epoch-student-lock-postgrest\.test\.mjs/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
});


test('M-083 rollback and audit failure injection stays isolated and service-only',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m083-transaction-rollback.sql',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m083-rollback-postgrest.test.mjs',import.meta.url),'utf8');
  assert.match(sql,/CI-ONLY PostgreSQL rollback/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/perform public\.m059_take_student_gate\(p_student_id\)/);
  assert.match(sql,/from public\.m082_master_epoch where id=1 for share/);
  assert.match(sql,/M083_INJECTED_FAILURE/);
  assert.match(sql,/insert into public\.m083_test_audit/);
  assert.match(sql,/revoke all on function public\.m083_student_change_with_audit/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.doesNotMatch(sql,/^\s*lock\s+table\b/im);
  assert.match(http,/M083_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M083_STUDENT_NAME_PARTIALLY_COMMITTED/);
  assert.match(http,/M083_GATE_REVISION_PARTIALLY_COMMITTED/);
  assert.match(http,/M083_AUDIT_EVENT_PARTIALLY_COMMITTED/);
  assert.match(http,/M083_MASTER_EPOCH_INCREMENT_PARTIALLY_COMMITTED/);
  assert.match(http,/M083_ANON_ACCESS_ALLOWED/);
  assert.match(runner,/tests\/fixtures\/m083-transaction-rollback\.sql/);
  assert.match(runner,/tests\/m083-rollback-postgrest\.test\.mjs/);
  assert.ok(runner.indexOf("tests/fixtures/m082-scoped-epoch-locks.sql")<
    runner.indexOf("tests/fixtures/m083-transaction-rollback.sql"));
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
});


test('M-084 trusted SHA-256 proof remains PostgreSQL-internal and not a deployed archive API',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m084-server-digest-proof.sql',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m084-server-digest-postgrest.test.mjs',import.meta.url),'utf8');
  const active=readFileSync(new URL('../server/api/_lib/studentReportDraftArchives.js',import.meta.url),'utf8');
  assert.match(sql,/CI-ONLY proof of PostgreSQL-computed SHA-256/);
  assert.match(sql,/pg_catalog\.sha256/);
  assert.match(sql,/pg_catalog\.convert_to\(v_serialized,'UTF8'\)/);
  assert.match(sql,/p_claimed_hash is distinct from v_hash/);
  assert.match(sql,/HASH_MISMATCH/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/revoke all on function public\.m084_postgres_snapshot_digest/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.doesNotMatch(sql,/^\s*lock\s+table\b/im);
  assert.doesNotMatch(sql,/insert into public\.student_report_draft_archives/i);
  assert.match(http,/M084_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M084_DB_HASH_DID_NOT_MATCH_ITS_SERIALIZATION/);
  assert.match(http,/M084_JSONB_OBJECT_KEY_ORDER_WAS_NOT_STABLE/);
  assert.match(http,/M084_ANONYMOUS_DIGEST_RPC_ALLOWED/);
  assert.match(runner,/tests\/fixtures\/m084-server-digest-proof\.sql/);
  assert.match(runner,/tests\/m084-server-digest-postgrest\.test\.mjs/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.doesNotMatch(active,/m084_postgres_snapshot_digest/);
  assert.match(active,/function canonical\(value\)/);
});


test('M-085 SHA-256 cross-runtime diagnostics stay test-only and mirror app canonical source',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m085-canonical-transport-proof.sql',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m085-cross-runtime-digest-postgrest.test.mjs',import.meta.url),'utf8');
  const helper=readFileSync(new URL('./helpers/m085-js-canonical-reference.mjs',import.meta.url),'utf8');
  const active=readFileSync(new URL('../server/api/_lib/studentReportDraftArchives.js',import.meta.url),'utf8');
  const extract=text=>text.match(/function canonical\(value\) \{[\s\S]*?\n\}/)?.[0]??null;
  assert.ok(extract(active),'active app canonical must be extractable');
  assert.equal(extract(helper),extract(active),'test-only canonical mirror drifted from app');
  assert.match(sql,/CI-ONLY cross-runtime SHA-256 transport experiment/);
  assert.match(sql,/canonicalEnforced',false/);
  assert.match(sql,/p_serialized::jsonb/);
  assert.match(sql,/pg_catalog\.sha256/);
  assert.match(sql,/CONTENT_MISMATCH/);
  assert.match(sql,/HASH_MISMATCH/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/revoke all on function public\.m085_transport_digest_check/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.doesNotMatch(sql,/insert into public\.student_report_draft_archives/i);
  assert.doesNotMatch(sql,/^\s*lock\s+table\b/im);
  assert.match(http,/M085_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M085_CROSS_RUNTIME_HASH_GAP_NOT_REPRODUCED/);
  assert.match(http,/M085_UNEXPECTED_BYTE_EQUALITY/);
  assert.match(http,/M085_ANON_DIGEST_RPC_ALLOWED/);
  assert.match(http,/transport verification accepts noncanonical JSON/);
  assert.match(runner,/tests\/fixtures\/m085-canonical-transport-proof\.sql/);
  assert.match(runner,/tests\/helpers\/m085-js-canonical-reference\.mjs/);
  assert.match(runner,/tests\/m085-cross-runtime-digest-postgrest\.test\.mjs/);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--volume|--mount)\b/);
  assert.doesNotMatch(active,/m085_transport_digest_check/);
});


test('M-086 DB-generated archive candidate proves its own direct legacy bypass and stays CI-only',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m086-db-generated-archive-hash.sql',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m086-db-generated-archive-postgrest.test.mjs',import.meta.url),'utf8');
  const legacy=readFileSync(new URL('./fixtures/m058-multisource-atomic-snapshot.sql',import.meta.url),'utf8');
  const active=readFileSync(new URL('../server/api/_lib/studentReportDraftArchives.js',import.meta.url),'utf8');
  assert.match(sql,/CI-ONLY database-generated archive digest wrapper/);
  assert.match(sql,/NEVER DEPLOY/);
  assert.match(sql,/pg_catalog\.sha256/);
  assert.match(sql,/pg_catalog\.convert_to\(p_snapshot::text,'UTF8'\)/);
  assert.match(sql,/public\.m058_multisource_archive_candidate/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/revoke all on function public\.m086_archive_with_db_digest/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  const signature=sql.match(/create function public\.m086_archive_with_db_digest\(([^)]*)\)/)?.[1];
  assert.equal(signature?.trim(),'p_student_id uuid,p_month date,p_snapshot jsonb',
    'M-086 RPC must not have any caller-supplied hash argument');
  assert.match(http,/M086_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M086_LEGACY_BYPASS_DID_NOT_PERSIST/);
  assert.match(http,/M086_WRAPPER_ACCEPTED_CALLER_HASH/);
  assert.match(http,/M086_ANON_ARCHIVE_WRAPPER_ALLOWED/);
  assert.match(http,/m058_multisource_archive_candidate/);
  assert.match(legacy,/p_hash !~ '\^\[a-f0-9\]\{64\}\$'/);
  assert.match(runner,/tests\/fixtures\/m086-db-generated-archive-hash\.sql/);
  assert.match(runner,/tests\/m086-db-generated-archive-postgrest\.test\.mjs/);
  assert.ok(runner.indexOf('tests/fixtures/m058-multisource-atomic-snapshot.sql')<
    runner.indexOf('tests/fixtures/m086-db-generated-archive-hash.sql'));
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.doesNotMatch(active,/m086_archive_with_db_digest/);
  assert.doesNotMatch(sql,/^\s*lock\s+table\b/im);
});


test('M-087 DB-generated digest cannot attest invented metadata and remains Docker-only',()=>{
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m087-snapshot-metadata-provenance-postgrest.test.mjs',import.meta.url),'utf8');
  const wrapper=readFileSync(new URL('./fixtures/m086-db-generated-archive-hash.sql',import.meta.url),'utf8');
  const unsafe=readFileSync(new URL('./fixtures/m058-multisource-atomic-snapshot.sql',import.meta.url),'utf8');
  const active=readFileSync(new URL('../server/api/_lib/studentReportDraftArchives.js',import.meta.url),'utf8');
  assert.match(http,/M087_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M087_REQUIRES_M086_GOOD_AND_RAW_BYPASS/);
  assert.match(http,/M087_FAKE_METADATA_NOT_PERSISTED/);
  assert.match(http,/M087_STUDENT_TAMPER_CREATED_ARCHIVE/);
  assert.match(http,/M087_ANON_DB_HASH_ARCHIVE_ALLOWED/);
  assert.match(http,/M087 synthetic warning invented by caller/);
  assert.match(http,/M087 synthetic missing field invented by caller/);
  assert.match(http,/m086_archive_with_db_digest/);
  assert.match(wrapper,/pg_catalog\.sha256/);
  assert.match(unsafe,/M-065: shape-only restrictions; these are NOT provenance validation/);
  assert.match(unsafe,/jsonb_array_elements\(p_snapshot->'warnings'\)/);
  assert.match(unsafe,/jsonb_array_elements\(p_snapshot->'missing'\)/);
  assert.match(runner,/tests\/m087-snapshot-metadata-provenance-postgrest\.test\.mjs/);
  assert.match(runner,/\$m087Archives\.Trim\(\) -ne '4'/);
  assert.ok(runner.indexOf('tests/m086-db-generated-archive-postgrest.test.mjs')<
    runner.indexOf('tests/m087-snapshot-metadata-provenance-postgrest.test.mjs'));
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--mount|--volume)\b/);
  assert.doesNotMatch(active,/m087_|m086_archive_with_db_digest/);
});


test('M-088 preview metadata strings mirror active policy; guarded archive remains CI-only',()=>{
  const preview=readFileSync(new URL('../server/api/_lib/studentMonthlyPreview.js',import.meta.url),'utf8');
  const sql=readFileSync(new URL('./fixtures/m088-preview-metadata-contract.sql',import.meta.url),'utf8');
  const http=readFileSync(new URL('./m088-preview-metadata-contract-postgrest.test.mjs',import.meta.url),'utf8');
  const runner=readFileSync(new URL('../scripts/m077-local-postgrest-smoke.ps1',import.meta.url),'utf8');
  const active=readFileSync(new URL('../server/api/_lib/studentReportDraftArchives.js',import.meta.url),'utf8');
  const labels=[...preview.matchAll(/missing\.push\('([^']+)'\)/g)].map(m=>m[1]);
  const sqlLabels=[...sql.matchAll(/v_missing:=v_missing\|\|pg_catalog\.jsonb_build_array\('([^']+)'\)/g)].map(m=>m[1]);
  assert.equal(labels.length,10,'M-088 expected all ten active missing rules');
  assert.deepEqual(sqlLabels,labels,'M-088 SQL missing rules drifted from active preview');
  const sourceBlock=preview.match(/const warnings=\[([\s\S]*?)\];/)?.[1];
  const sqlBlock=sql.match(/v_warnings:=pg_catalog\.jsonb_build_array\(([\s\S]*?)\);/)?.[1];
  assert.ok(sourceBlock&&sqlBlock,'M-088 warnings must remain parseable');
  const extract=text=>[...text.matchAll(/'([^']+)'/g)].map(m=>m[1]);
  const warningTexts=extract(sourceBlock);
  assert.equal(warningTexts.length,4);
  assert.deepEqual(extract(sqlBlock),warningTexts,'M-088 warnings differ from preview');
  for(const field of ['nis','className','guardianName','program',
    'birthDate','birthPlace','guardianPhone','guardianAddress']){
    assert.ok(sql.includes("v_profile->>'"+field+"'"),'missing profile rule: '+field);
  }
  for(const field of ['kerajinan','kesopanan','kedisiplinan',
    'tanggungJawab','toleransi','komunikasi']){
    assert.ok(sql.includes("v_attitudes->>'"+field+"'"),'missing attitude rule: '+field);
  }
  assert.match(sql,/CI-ONLY preview metadata policy consistency experiment/);
  assert.match(sql,/public\.m086_archive_with_db_digest/);
  assert.match(sql,/METADATA_MISMATCH/);
  assert.match(sql,/revoke all on function public\.m088_archive_with_metadata_guard/);
  assert.match(sql,/from public,anon,authenticated/);
  assert.match(sql,/to service_role/);
  assert.doesNotMatch(sql,/pg_catalog\.coalesce\(/);
  assert.doesNotMatch(sql,/^\s*lock\s+table\b/im);
  assert.match(http,/M088_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M088_PREVIEW_METADATA_POLICY_PARITY_FAILED/);
  assert.match(http,/M088_UNGUARDED_METADATA_BYPASS_NOT_REPRODUCED/);
  assert.match(http,/M088_ANON_METADATA_RPC_ALLOWED/);
  assert.match(runner,/tests\/fixtures\/m088-preview-metadata-contract\.sql/);
  assert.match(runner,/tests\/m088-preview-metadata-contract-postgrest\.test\.mjs/);
  assert.match(runner,/\$m088Archives\.Trim\(\) -ne '6'/);
  assert.ok(runner.indexOf('tests/m087-snapshot-metadata-provenance-postgrest.test.mjs')<
    runner.indexOf('tests/m088-preview-metadata-contract-postgrest.test.mjs'));
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker rm -f \$containers\[\$i\]/);
  assert.match(runner,/docker network rm \$network/);
  assert.doesNotMatch(runner,/(?:--publish|--volume|--mount)\b/);
  assert.doesNotMatch(active,/m088_archive_with_metadata_guard/);
});
