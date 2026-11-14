#!/usr/bin/env bash
# M-143 clean install: empty DB no network; populated DB isolated internal network only.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(git branch --show-current)" == feat/counselor-report-foundation ]]
[[ -z "$(git status --porcelain)" ]]
for v in SUPABASE_URL SUPABASE_SECRET_KEY DATABASE_URL PGHOST PGPASSWORD VERCEL_ENV; do
  if [[ -n "${!v:-}" ]]; then echo "M143_HOSTED_ENV_FORBIDDEN $v"; exit 1; fi
done
echo "M-143A exact commit $(git rev-parse HEAD)"
node --test tests/m143-clean-pack.test.mjs
# Fail fast on shared concurrency harness before starting Docker or browser work.
node --check tests/m143j-concurrency.mjs
pg=""; rest=""; network=""; log="$(mktemp)"
cleanup(){ if [[ -n "$rest" ]]; then docker rm -f "$rest" >/dev/null 2>&1 || true; fi; if [[ -n "$pg" ]]; then docker rm -f "$pg" >/dev/null 2>&1 || true; fi; if [[ -n "$network" ]]; then docker network rm "$network" >/dev/null 2>&1 || true; fi; rm -f "$log"; }
trap cleanup EXIT
pack=db/rehearsal/m143/001-auth-counselor.sql
pack_b=db/rehearsal/m143/002-guarded-master-student.sql
pack_c=db/rehearsal/m143/003-guarded-journal-academic.sql
pack_d=db/rehearsal/m143/004-atomic-draft-archive.sql
pack_e=db/rehearsal/m143/005-teacher-journal.sql
pack_f=db/rehearsal/m143/006-teacher-administration.sql
pack_g=db/rehearsal/m143/007-legacy-read-closure.sql
pack_h=db/rehearsal/m143/008-sheet-outbox.sql
pack_i=db/rehearsal/m143/009-sheet-destination.sql
pack_j=db/rehearsal/m143/010-sheet-operator-health.sql
pack_k=db/rehearsal/m143/011-teacher-delivery-status.sql
pack_l=db/rehearsal/m143/012-operator-health-facade.sql
pack_m=db/rehearsal/m143/013-audit-read-closure.sql
psql_in(){ docker exec -i "$pg" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
# Preserve PG16; opt-in CI-only PG17 platform-shaped run.
pg17="${JG_M144_PG17:-0}"
[[ "$pg17" == 0 || "$pg17" == 1 ]]
image=postgres:16; bootstrap=postgres
if [[ "$pg17" == 1 ]]; then image=postgres:17; bootstrap=m144_fixture_root; fi
root_psql(){ docker exec -i "$pg" psql -X -U "$bootstrap" -d postgres -v ON_ERROR_STOP=1 "$@"; }
migration_preamble(){ if [[ "$pg17" == 1 ]]; then cat db/rehearsal/m144/pg17-migration-preamble.sql; fi; }
pg17_catalog(){ if [[ "$pg17" == 1 ]]; then psql_in -f - < tests/m144b1-pg17-catalog.sql; fi; }
scalar(){ psql_in -At -c "$1"; }
start(){
 pg="jg-m143-$1-$(openssl rand -hex 5)"
 if [[ "$1" == empty ]]; then
  docker run -d --rm --network none --name "$pg" -e POSTGRES_PASSWORD="local-$(openssl rand -hex 24)" -e POSTGRES_USER="$bootstrap" -e POSTGRES_DB=postgres "$image" >/dev/null
 else
  network="jg-m143-net-$(openssl rand -hex 5)"
  docker network create --driver bridge --internal "$network" >/dev/null
  docker run -d --rm --network "$network" --network-alias m143-pg --name "$pg" -e POSTGRES_PASSWORD="local-$(openssl rand -hex 24)" -e POSTGRES_USER="$bootstrap" -e POSTGRES_DB=postgres "$image" >/dev/null
 fi
 local ready=0
 for i in $(seq 1 90); do
  if [[ "$(docker exec "$pg" cat /proc/1/comm 2>/dev/null || true)" == postgres ]] && [[ "$(root_psql -At -c 'select 1' 2>/dev/null || true)" == 1 ]]; then ready=1;break;fi
  sleep 0.5
 done
 [[ "$ready" == 1 ]]
 if [[ "$pg17" == 1 ]]; then
  root_psql -f - < tests/m144b1-pg17-platform.sql
  psql_in -c 'create schema extensions;'
  [[ "$(scalar "select current_user='postgres' and session_user='postgres' and not rolsuper and rolcreaterole and rolcreatedb and rolbypassrls and current_setting('server_version_num')::int/10000=17 and current_setting('createrole_self_grant')='' from pg_roles where rolname=current_user")" == t ]]
 else
  psql_in -c 'create schema extensions; create role anon; create role authenticated; create role service_role bypassrls;'
 fi
 local n=0
 for file in supabase/migrations/*.sql; do
  echo "M-143A baseline $file"
  psql_in -f - < "$file"; n=$((n+1))
 done
 [[ "$n" == 14 ]]
}
stop(){ docker rm -f "$pg" >/dev/null; pg=""; }
snapshot="select md5((select row_to_json(r)::text from public.counselor_reports r where id='50000000-0000-4000-8000-000000000143')||'|'||(select (to_jsonb(a)-'digest_scheme')::text from public.student_report_draft_archives a where id='60000000-0000-4000-8000-000000000143'))"
start empty
if [[ "$pg17" == 1 ]]; then
 # Exact original pack must fail on owner role authorization, not arbitrary SQL.
 if psql_in --single-transaction -f - < "$pack" >"$log" 2>&1; then
  echo 'M144B1_EXPECTED_UNMODIFIED_FAILURE'; exit 1
 fi
 if ! grep -Eq 'ERROR:  (must be able to SET ROLE|permission denied to set role) "m138_auth_owner"' "$log"; then cat "$log"; exit 1; fi
 [[ "$(scalar "select to_regnamespace('m042_audit_prototype') is null and to_regnamespace('m138_auth_private') is null and not exists(select 1 from pg_roles where rolname='m138_auth_owner') and has_table_privilege('service_role','public.students','INSERT')")" == t ]]
 echo 'M-144B1 PG17 unmodified original pack role-switch failure and rollback PASS'
fi
{ migration_preamble; cat "$pack" "$pack_b" "$pack_c" "$pack_d" "$pack_e" "$pack_f" "$pack_g" "$pack_h" "$pack_i" "$pack_j" "$pack_k" "$pack_l" "$pack_m"; } | psql_in --single-transaction -f -
pg17_catalog
psql_in -f - < tests/m143-clean-catalog.sql
psql_in -f - < tests/m143b-clean-catalog.sql
psql_in -f - < tests/m143c-clean-catalog.sql
psql_in -f - < tests/m143d-clean-catalog.sql
psql_in -f - < tests/m143f-clean-catalog.sql
psql_in -f - < tests/m143k-clean-catalog.sql
psql_in -f - < tests/m143m-clean-catalog.sql
psql_in -f - < tests/m143n-clean-catalog.sql
psql_in -f - < tests/m143o-clean-catalog.sql
psql_in -f - < tests/m143p-clean-catalog.sql
psql_in -f - < tests/m143q-clean-catalog.sql
psql_in -f - < tests/m143t-operator-catalog.sql
psql_in -f - < tests/m143s-residual-privilege-catalog.sql
# Negative drift probes: isolated empty DB only; expected exact errors, not arbitrary failure.
psql_in -c 'grant select(material) on public.journals to service_role;'
if psql_in -f - < tests/m143s-residual-privilege-catalog.sql >"$log" 2>&1; then echo 'M143S_EXPECTED_RAW_DRIFT_FAILURE'; exit 1; fi
if ! grep -q 'ERROR:  M143S_RAW_READ public.journals service_role' "$log"; then cat "$log"; exit 1; fi
psql_in -c 'revoke select(material) on public.journals from service_role;'
psql_in -c "create function public.m143_teacher_read() returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as \$\$ select null::jsonb; \$\$; revoke all on function public.m143_teacher_read() from public,anon,authenticated; grant execute on function public.m143_teacher_read() to service_role;"
if psql_in -f - < tests/m143s-residual-privilege-catalog.sql >"$log" 2>&1; then echo 'M143S_EXPECTED_OVERLOAD_FAILURE'; exit 1; fi
if ! grep -q 'ERROR:  M143S_UNREVIEWED_RPC' "$log"; then cat "$log"; exit 1; fi
psql_in -c 'drop function public.m143_teacher_read();'
psql_in -c 'grant select on public.m104_journal_write_audits to service_role;'
if psql_in -f - < tests/m143s-residual-privilege-catalog.sql >"$log" 2>&1; then echo 'M143V_EXPECTED_AUDIT_DRIFT_FAILURE'; exit 1; fi
if ! grep -q 'ERROR:  M143S_RAW_READ public.m104_journal_write_audits service_role' "$log"; then cat "$log"; exit 1; fi
psql_in -c 'revoke select on public.m104_journal_write_audits from service_role;'
psql_in -f - < tests/m143s-residual-privilege-catalog.sql
echo 'M-143E3C4D negative audit read drift PASS: grant detected, reverted, catalog restored'
# Recovery is checked again in the final populated run; confirm fresh baseline too.
echo 'M-143E3C4A negative drift PASS: raw column grant and unexpected public overload detected, reverted'
[[ "$(scalar 'select count(*) from public.students')" == 0 ]]
stop
start upgrade
psql_in -f - < tests/m143-upgrade-seed.sql
before="$(scalar "$snapshot")"; [[ "$before" =~ ^[a-f0-9]{32}$ ]]
# Force a genuine late transaction failure AFTER all candidate DDL succeeds.
# Require exact injected marker; a syntax/ACL error is NOT a rollback PASS.
if { migration_preamble; cat "$pack" "$pack_b" "$pack_c" "$pack_d" "$pack_e" "$pack_f" "$pack_g" "$pack_h" "$pack_i" "$pack_j" "$pack_k" "$pack_l" "$pack_m"; printf '\nDO $fail$ BEGIN RAISE EXCEPTION '\''M143_INJECTED_LATE_FAILURE'\''; END; $fail$;\n'; } | psql_in --single-transaction -f - >"$log" 2>&1; then
 echo 'M143_EXPECTED_FAILURE_MISSING'; exit 1
fi
if ! grep -q 'ERROR:  M143_INJECTED_LATE_FAILURE' "$log"; then cat "$log"; exit 1; fi
[[ "$(scalar "select to_regnamespace('m140_counselor_private') is null and to_regnamespace('m138_auth_private') is null and to_regnamespace('m143_sheet_private') is null and to_regnamespace('m143_delivery_private') is null and to_regnamespace('m143_operator_private') is null and to_regclass('public.m059_student_write_gates') is null and not exists(select 1 from pg_roles where rolname in ('m142_counselor_admin_owner','m108_master_owner','m124_student_owner','m143_academic_owner','m143_journal_owner','m143_archive_owner','m143_teacher_session_owner','m143_teacher_admin_owner','m143_recap_owner','m143_sheet_enqueue_owner','m143_sheet_worker_owner','m143_sheet_health_owner','m143_delivery_status_owner','m143_operator_health_owner'))")" == t ]]
[[ "$(scalar "select has_table_privilege('service_role','public.students','INSERT') and has_function_privilege('service_role','public.counselor_write_report(uuid,text,jsonb)','EXECUTE')")" == t ]]
[[ "$(scalar "$snapshot")" == "$before" ]]
if [[ "$pg17" == 1 ]]; then
 [[ "$(scalar "select not exists(select 1 from pg_roles where rolname ~ '^m[0-9]+_.*_owner$') and current_setting('createrole_self_grant')=''")" == t ]]
fi
echo 'M-143A late DDL failure rollback PASS: roles, grants, schemas and historical rows unchanged'
{ migration_preamble; cat "$pack" "$pack_b" "$pack_c" "$pack_d" "$pack_e" "$pack_f" "$pack_g" "$pack_h" "$pack_i" "$pack_j" "$pack_k" "$pack_l" "$pack_m"; } | psql_in --single-transaction -f -
pg17_catalog
psql_in -f - < tests/m143-clean-catalog.sql
psql_in -f - < tests/m143b-clean-catalog.sql
psql_in -f - < tests/m143c-clean-catalog.sql
psql_in -f - < tests/m143d-clean-catalog.sql
psql_in -f - < tests/m143f-clean-catalog.sql
psql_in -f - < tests/m143k-clean-catalog.sql
psql_in -f - < tests/m143m-clean-catalog.sql
psql_in -f - < tests/m143n-clean-catalog.sql
psql_in -f - < tests/m143o-clean-catalog.sql
psql_in -f - < tests/m143p-clean-catalog.sql
psql_in -f - < tests/m143q-clean-catalog.sql
psql_in -f - < tests/m143t-operator-catalog.sql
psql_in -f - < tests/m143s-residual-privilege-catalog.sql
[[ "$(scalar "$snapshot")" == "$before" ]]
psql_in -f - < tests/m143b-clean-runtime.sql
psql_in -f - < tests/m143-clean-runtime.sql
psql_in -f - < tests/m143c-clean-runtime.sql
psql_in -f - < tests/m143d-clean-runtime.sql
psql_in -f - < tests/m143f-clean-runtime.sql
[[ "$(scalar "$snapshot")" == "$before" ]]
# Real clean PostgREST, isolated network only, no public ports or hosted keys.
node tests/m143e-transport-seed.mjs | psql_in -f -
rest="jg-m143-rest-$(openssl rand -hex 5)"
authpass="$(openssl rand -hex 24)"
jwtsecret="$(openssl rand -hex 32)"
psql_in -c "create role m143_authenticator login noinherit password '$authpass'; grant anon,authenticated,service_role to m143_authenticator;"
docker run -d --rm --network "$network" --network-alias m143-rest --name "$rest" -e "PGRST_DB_URI=postgres://m143_authenticator:$authpass@m143-pg:5432/postgres" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e "PGRST_JWT_SECRET=$jwtsecret" -e PGRST_SERVER_PORT=3001 postgrest/postgrest:v12.2.8 >/dev/null
docker run --rm --network "$network" -v "$PWD:/repo:ro" -w /repo -e JG_M143_TEST_BASE=http://m143-rest:3001 -e "JG_M143_JWT_SECRET=$jwtsecret" node:24-alpine sh -c 'node -e "let i=0;const t=setInterval(async()=>{try{let r=await fetch(\"http://m143-rest:3001/\");if(r.ok){clearInterval(t);process.exit(0)}}catch{}if(++i>60){clearInterval(t);process.exit(1)}},500)" && node --test tests/m143e-clean-postgrest.test.mjs tests/m143g-teacher-postgrest.test.mjs'
if [[ "${JG_M143_FULLSTACK_BROWSER:-}" == 1 ]]; then
 node tests/m143i-fullstack-seed.mjs | psql_in -f -
 node tests/m143l-teacher-admin-seed.mjs | psql_in -f -
 [[ -d "$PWD/dist" && -d "$PWD/node_modules/@playwright/test" ]]
 evidence="$(mktemp -d)"
 if [[ -n "${RUNNER_TEMP:-}" ]]; then evidence="$RUNNER_TEMP/m143d4-browser-evidence"; mkdir -p "$evidence"; fi
 docker run --rm --network "$network" --shm-size=1g -v "$PWD:/repo:ro" -v "$evidence:/evidence" -w /repo -e GITHUB_ACTIONS -e GITHUB_REPOSITORY -e JG_M143_LOCAL_FIXTURE=synthetic-only -e JG_M143_TEST_BASE=http://m143-rest:3001 -e "JG_M143_JWT_SECRET=$jwtsecret" -e JG_M131_TLS_KEY=/tmp/m143d4.key -e JG_M131_TLS_CERT=/tmp/m143d4.crt mcr.microsoft.com/playwright:v1.56.1-noble sh -c 'openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout "$JG_M131_TLS_KEY" -out "$JG_M131_TLS_CERT" -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 >/dev/null 2>&1 && node node_modules/@playwright/test/cli.js test -c playwright.m143i.config.mjs'
 psql_in -f - < tests/m143i-fullstack-postcheck.sql
 psql_in -f - < tests/m143l-teacher-admin-postcheck.sql
 psql_in -c "update m143_teacher_admin_private.control set enabled=false where singleton;"
 [[ "$(scalar "$snapshot")" == "$before" ]]
 echo 'M-143D4 actual browser/HTTPS/PostgREST acceptance PASS'
 JG_M143_CONCURRENCY_CONTAINER="$pg" node tests/m143j-concurrency.mjs
 [[ "$(scalar "$snapshot")" == "$before" ]]
 psql_in -c "update m140_counselor_private.control set writes_open=false where singleton;"
fi
psql_in -f - < tests/m143k-clean-runtime.sql
psql_in -f - < tests/m143m-clean-runtime.sql
psql_in -f - < tests/m143n-clean-runtime.sql
node tests/m143n-sheet-transport-seed.mjs | psql_in -f -
docker run --rm --network "$network" -v "$PWD:/repo:ro" -w /repo -e JG_M143_TEST_BASE=http://m143-rest:3001 -e "JG_M143_JWT_SECRET=$jwtsecret" node:24-alpine node --test tests/m143n-sheet-postgrest.test.mjs
psql_in -f - < tests/m143n-sheet-postcheck.sql
node tests/m143o-sheet-seed.mjs | psql_in -f -
docker run --rm --network "$network" -v "$PWD:/repo:ro" -w /repo -e JG_M143_TEST_BASE=http://m143-rest:3001 -e "JG_M143_JWT_SECRET=$jwtsecret" node:24-alpine node --test tests/m143o-sheet-postgrest.test.mjs
psql_in -f - < tests/m143o-sheet-postcheck.sql
psql_in -f - < tests/m143p-health-runtime.sql
psql_in -f - < tests/m143q-delivery-status-runtime.sql
psql_in -f - < tests/m143t-operator-runtime.sql
node tests/m143t-operator-seed.mjs | psql_in -f -
docker run --rm --network "$network" -v "$PWD:/repo:ro" -w /repo -e JG_M143_TEST_BASE=http://m143-rest:3001 -e "JG_M143_JWT_SECRET=$jwtsecret" node:24-alpine node --test tests/m143t-operator-postgrest.test.mjs
psql_in -c "delete from m143_operator_private.grants;"
docker run --rm --network "$network" -v "$PWD:/repo:ro" -w /repo -e JG_M143_TEST_BASE=http://m143-rest:3001 -e "JG_M143_JWT_SECRET=$jwtsecret" node:24-alpine node --test tests/m143p-health-postgrest.test.mjs
psql_in -c "update m143_sheet_private.workers set enabled=false; update m143_sheet_private.control set enabled=false where singleton;"

[[ "$(scalar "$snapshot")" == "$before" ]]
psql_in -c "update m136_maintenance_private.source_write_control set writes_open=false; update m136_maintenance_private.archive_write_control set writes_open=false where singleton;"
psql_in -f - < tests/m143s-residual-privilege-catalog.sql
pg17_catalog
docker rm -f "$rest" >/dev/null; rest=""
stop
docker network rm "$network" >/dev/null; network=""
echo 'M-143D1 actual clean PostgREST and renderer transport PASS'

echo 'M-143A/B/C1/C2 PASS: fresh baseline, populated upgrade, real late rollback, guarded lifecycle and history preservation; PARTIAL PACK ONLY'
