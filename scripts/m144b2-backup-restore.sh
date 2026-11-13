#!/usr/bin/env bash
# M-144B2 disposable PG17 backup/restore; NEVER a hosted backup or recovery command.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ "$(git branch --show-current)" == feat/counselor-report-foundation ]]
[[ -z "$(git status --porcelain)" ]]
for v in SUPABASE_URL SUPABASE_SECRET_KEY SUPABASE_SERVICE_ROLE_KEY DATABASE_URL PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGSERVICE PGSERVICEFILE VERCEL_ENV; do
 [[ -z "${!v:-}" ]] || { echo "M144B2_HOSTED_ENV_FORBIDDEN $v"; exit 1; }
done
node scripts/m144b2-backup-restore.mjs --check
node --test tests/m144b2-backup-restore.test.mjs
tmp="$(mktemp -d)"
containers=()
cleanup(){ for c in "${containers[@]}"; do docker rm -f "$c" >/dev/null 2>&1 || true; done; rm -rf "$tmp"; }
trap cleanup EXIT
root(){ local c="$1"; shift; docker exec -i "$c" psql -X -qAt -U m144_fixture_root -d postgres -v ON_ERROR_STOP=1 "$@"; }
db(){ local c="$1"; shift; docker exec -i "$c" psql -X -qAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
guard(){ local c="$1"; [[ "$c" =~ ^jg-m144b2-(source|verify|recover)-[a-f0-9]{10}$ ]]
 [[ "$(docker inspect --format '{{.Config.Image}}|{{.HostConfig.NetworkMode}}|{{.HostConfig.AutoRemove}}|{{len .HostConfig.PortBindings}}' "$c")" == 'postgres:17|none|true|0' ]]
}
start(){
 local kind="$1" c ready=0; c="jg-m144b2-$kind-$(openssl rand -hex 5)"
 containers+=("$c")
 docker run -d --rm --network none --name "$c" -e POSTGRES_USER=m144_fixture_root -e POSTGRES_DB=postgres -e POSTGRES_PASSWORD="local-$(openssl rand -hex 24)" postgres:17 >/dev/null
 guard "$c"
 for i in $(seq 1 90); do
  if [[ "$(docker exec "$c" cat /proc/1/comm 2>/dev/null || true)" == postgres ]] && [[ "$(root "$c" -c 'select 1' 2>/dev/null || true)" == 1 ]]; then ready=1;break;fi
  sleep 0.5
 done
 [[ "$ready" == 1 ]]
 if [[ "$kind" == source ]]; then
  root "$c" -f - < tests/m144b1-pg17-platform.sql
 else
  # Recreate exact synthetic globals before database restore, but not default ACLs:
  # the custom dump must restore those. No managed hosted role changes.
  sed '/^-- Observed platform-shaped public defaults/,$d' tests/m144b1-pg17-platform.sql | root "$c" -f -
  root "$c" -c 'create role supabase_admin nologin;'
 fi
 [[ "$(db "$c" -c "select current_user='postgres' and session_user='postgres' and not rolsuper and rolcreaterole and rolcreatedb and rolbypassrls and current_setting('server_version_num')::int/10000=17 and current_setting('createrole_self_grant')='' from pg_roles where rolname=current_user")" == t ]]
 started="$c"
}
tables=(teachers subjects students journals journal_students api_rate_limits journal_audit_logs counselor_reports counselor_report_events student_academic_profiles student_monthly_attitudes student_report_draft_archives)
history(){ db "$1" -c "select jsonb_agg(jsonb_build_object('version',version,'name',name,'sha256',encode(sha256(convert_to(array_to_string(statements,E'\\n'),'UTF8')),'hex'),'statement_count',cardinality(statements)) order by version) from supabase_migrations.schema_migrations" | node scripts/m144b2-backup-restore.mjs --verify-history; }
archive(){ db "$1" -c "select to_jsonb(a)-'digest_scheme' from public.student_report_draft_archives a where id='60000000-0000-4000-8000-000000000143'" | node scripts/m144b2-backup-restore.mjs --verify-archive; }
data_snapshot(){
 local c="$1" t projection
 for t in "${tables[@]}"; do
  # Only the two explicitly added columns may be excluded after candidate commit.
  projection='to_jsonb(r)'
  if [[ "$t" == teachers ]]; then projection="to_jsonb(r)-'m140_counselor_epoch'"; fi
  if [[ "$t" == student_report_draft_archives ]]; then projection="to_jsonb(r)-'digest_scheme'"; fi
  db "$c" -c "select '$t|'||count(*)||'|'||encode(sha256(convert_to(coalesce(jsonb_agg($projection order by ($projection)::text),'[]'::jsonb)::text,'UTF8')),'hex') from public.$t r"
 done
}
schema_snapshot(){
 docker exec "$1" pg_dump -U postgres -d postgres --schema-only --no-password | sed -E '/^\\(un)?restrict /d'
}
observe(){
 local c="$1" prefix="$2"; guard "$c"
 schema_snapshot "$c" > "$tmp/$prefix.schema"
 db "$c" -f - < tests/m144b2-backup-catalog.sql > "$tmp/$prefix.catalog"
 data_snapshot "$c" > "$tmp/$prefix.data"
 [[ "$(wc -l < "$tmp/$prefix.data")" == 12 ]]
 # All 12 baseline tables must have historical synthetic rows (including trigger audit).
 [[ "$(grep -Ec '^[a-z_]+\|[1-9][0-9]*\|[a-f0-9]{64}$' "$tmp/$prefix.data")" == 12 ]]
 history "$c"; archive "$c"
}
compare(){
 local prefix="$1"
 cmp "$tmp/source.schema" "$tmp/$prefix.schema"
 cmp "$tmp/source.catalog" "$tmp/$prefix.catalog"
 cmp "$tmp/source.data" "$tmp/$prefix.data"
 echo "M-144B2 $prefix exact schema, role/ACL/RLS, constraints/functions, 12-table row checksum PASS"
}
verify_backup(){ (cd "$tmp" && sha256sum --check --status backup.sha256) && docker exec -i "$source" pg_restore --list < "$tmp/baseline.dump" >/dev/null; }
restore(){
 local c="$1"; guard "$c"; verify_backup
 [[ "$c" != "$source" ]]
 [[ "$(db "$c" -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')")" == 0 ]]
 # Synthetic supabase_admin defaults are part of the dump. Temporary bootstrap
 # membership is necessary to restore its default ACL as postgres. Revoke before comparison.
 root "$c" -c 'grant supabase_admin to postgres with inherit true, set true;'
 docker exec -i "$c" pg_restore -U postgres -d postgres --no-password --exit-on-error --single-transaction < "$tmp/baseline.dump"
 root "$c" -c 'revoke supabase_admin from postgres;'
 [[ "$(db "$c" -c "select not pg_has_role('postgres','supabase_admin','MEMBER')")" == t ]]
}
start source; source="$started"
db "$source" -c 'create schema extensions;'
for file in supabase/migrations/*.sql; do db "$source" -f - < "$file"; done
db "$source" -f - < tests/m143-upgrade-seed.sql
db "$source" -f - < tests/m144b2-recovery-seed.sql
node scripts/m144b2-backup-restore.mjs --emit-history | db "$source" -f -
observe "$source" source
[[ "$(db "$source" -c "select to_regnamespace('m143_sheet_private') is null and has_table_privilege('service_role','public.students','INSERT')")" == t ]]
docker exec "$source" pg_dump -U postgres -d postgres --format=custom --no-password > "$tmp/baseline.dump"
[[ -s "$tmp/baseline.dump" ]]
(cd "$tmp" && sha256sum baseline.dump > backup.sha256)
verify_backup
echo 'M-144B2 custom backup archive SHA-256 and TOC PASS'
# Prove a modified archive is rejected by the checksum gate without trying restore.
cp "$tmp/baseline.dump" "$tmp/original.dump"
printf 'M144B2_CORRUPTION' >> "$tmp/baseline.dump"
if verify_backup; then echo 'M144B2_CORRUPT_BACKUP_ACCEPTED'; exit 1; fi
mv "$tmp/original.dump" "$tmp/baseline.dump"
verify_backup
echo 'M-144B2 corrupted backup rejected before restore PASS'
start verify; verification="$started"
restore "$verification"
observe "$verification" verify
compare verify
docker rm -f "$verification" >/dev/null
# All 13 exact candidate packs, same transaction with PG17 preamble.
{ cat db/rehearsal/m144/pg17-migration-preamble.sql; for f in db/rehearsal/m143/[0-9][0-9][0-9]-*.sql; do cat "$f"; done; } | db "$source" --single-transaction -f -
db "$source" -f - < tests/m144b1-pg17-catalog.sql
db "$source" -f - < tests/m143s-residual-privilege-catalog.sql
data_snapshot "$source" > "$tmp/migrated.data"
cmp "$tmp/source.data" "$tmp/migrated.data"
history "$source"; archive "$source"
[[ "$(db "$source" -c "select digest_scheme='legacy-node-v1' from public.student_report_draft_archives where id='60000000-0000-4000-8000-000000000143'")" == t ]]
[[ "$(db "$source" -c "select not exists(select 1 from m143_sheet_private.control where enabled) and not exists(select 1 from m140_counselor_private.control where writes_open)")" == t ]]
# Commit already completed. A separate failed acceptance transaction cannot undo it.
if db "$source" -c "do \$fail\$ begin raise exception 'M144B2_INJECTED_POST_COMMIT_FAILURE'; end; \$fail\$;" > "$tmp/failure.log" 2>&1; then echo 'M144B2_EXPECTED_POST_COMMIT_FAILURE_MISSING'; exit 1; fi
grep -Fq 'ERROR:  M144B2_INJECTED_POST_COMMIT_FAILURE' "$tmp/failure.log"
[[ "$(db "$source" -c "select to_regnamespace('m143_sheet_private') is not null and not has_any_column_privilege('service_role','public.students','INSERT')")" == t ]]
echo 'M-144B2 post-commit failure observed: migrated source intact and writer closed'
start recover; recovery="$started"
restore "$recovery"
observe "$recovery" recover
compare recover
[[ "$(db "$recovery" -c "select to_regnamespace('m143_sheet_private') is null and to_regnamespace('m138_auth_private') is null and not exists(select 1 from pg_roles where rolname ~ '^m[0-9]+_.*_owner$') and has_table_privilege('service_role','public.students','INSERT')")" == t ]]
# Source remains migrated and closed; no destructive in-place downgrade, no traffic switch.
db "$source" -f - < tests/m144b1-pg17-catalog.sql
db "$source" -f - < tests/m143s-residual-privilege-catalog.sql
echo 'M-144B2 FINAL PASS DISPOSABLE: baseline backup, independent restore, committed-candidate recovery, exact history/schema/ACL/data, source preserved'
