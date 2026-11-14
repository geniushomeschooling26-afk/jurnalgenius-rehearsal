#!/usr/bin/env bash
# Disposable local Docker only. Never use hosted SQL or backup endpoints.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ "$GITHUB_ACTIONS" == true && "$GITHUB_REPOSITORY" == geniushomeschooling26-afk/jurnalgenius-rehearsal && "$GITHUB_REF" == refs/heads/feat/counselor-report-foundation && "$JG_M144B2_R1" == synthetic-only ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" && -z "$(git status --porcelain)" ]]
for v in SUPABASE_URL SUPABASE_SECRET_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD DATABASE_URL PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGSERVICE PGSERVICEFILE VERCEL_TOKEN VERCEL_ENV DOCKER_HOST DOCKER_CONTEXT; do
 [[ -z "${!v:-}" ]] || { echo "M144B2_R1_FORBIDDEN_ENV $v";exit 1; }
done
node scripts/m144b2-r1-dependency-audit.mjs --check
image='postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929'
imageid='sha256:50903ccdcab597707a1f61c7ae016a06b0b548da53a6f7ad716d56b072bedba0'
docker pull --platform linux/amd64 "$image" >/dev/null
[[ "$(docker image inspect --format '{{.Id}}' "$image")" == "$imageid" ]]
tmp="$(mktemp -d)"; containers=()
cleanup(){ local rc=$?; for c in "${containers[@]}"; do docker rm -f "$c" >/dev/null 2>&1 || true; done; rm -rf "$tmp"; if [[ $rc == 0 ]];then for c in "${containers[@]}";do if docker inspect "$c" >/dev/null 2>&1;then exit 1;fi;done; [[ ! -e "$tmp" ]] || exit 1;echo M144B2_R1_DISPOSABLE_CLEANUP_PASS;fi; }
trap cleanup EXIT
guard(){ [[ "$1" =~ ^jg-m144b2r1-(source|restore|failed)-[a-f0-9]{10}$ ]]; [[ "$(docker inspect --format '{{.Image}}|{{.HostConfig.NetworkMode}}|{{.HostConfig.AutoRemove}}|{{len .HostConfig.PortBindings}}' "$1")" == "$imageid|none|true|0" ]]; }
root(){ local c="$1";shift;guard "$c";docker exec -i "$c" psql -X -qAt -U m144_fixture_root -d postgres -v ON_ERROR_STOP=1 "$@"; }
db(){ local c="$1";shift;guard "$c";docker exec -i "$c" psql -X -qAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
start(){ local kind="$1" c ready=0;c="jg-m144b2r1-$kind-$(openssl rand -hex 5)";containers+=("$c");docker run -d --rm --network none --platform linux/amd64 --name "$c" -e POSTGRES_USER=m144_fixture_root -e POSTGRES_DB=postgres -e POSTGRES_PASSWORD="local-$(openssl rand -hex 24)" "$image" >/dev/null;guard "$c";for i in $(seq 1 90);do if [[ "$(docker exec "$c" cat /proc/1/comm 2>/dev/null || true)" == postgres ]] && [[ "$(root "$c" -c 'select 1' 2>/dev/null || true)" == 1 ]];then ready=1;break;fi;sleep .5;done;[[ "$ready" == 1 ]];started="$c"; }
ctx(){ [[ "$(db "$1" -c "select current_user='postgres' and session_user='postgres' and not rolsuper and rolcreaterole and rolcreatedb and rolbypassrls and current_setting('server_version_num')::int/10000=17 and current_setting('createrole_self_grant')='' from pg_roles where rolname=current_user")" == t ]]; }
normalize(){ sed -E '/^\\(un)?restrict /d'; }
schema(){ guard "$1";docker exec "$1" pg_dump -U m144_fixture_root -d postgres --schema-only --no-password | normalize | node scripts/m144b2-r1-dependency-audit.mjs --normalize-schema; }
globals(){ guard "$1";docker exec "$1" pg_dumpall -U m144_fixture_root --roles-only --no-role-passwords --no-password | normalize; }
data(){ root "$1" <<'SQL'
select format('select %L||''|''||count(*)||''|''||encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb)::text,''UTF8'')),''hex'') from %I.%I r',n.nspname||'.'||c.relname,n.nspname,c.relname)
from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname not like 'pg_%' and n.nspname<>'information_schema' order by n.nspname,c.relname
\gexec
SQL
}
observe(){ local c="$1" prefix="$2";schema "$c" > "$tmp/$prefix.schema";globals "$c" > "$tmp/$prefix.roles";data "$c" > "$tmp/$prefix.data";db "$c" -f - < tests/m144b2-backup-catalog.sql | node scripts/m144b2-r1-dependency-audit.mjs --normalize-catalog > "$tmp/$prefix.catalog"; }
compare(){ local a="$1" b="$2";for k in schema roles data catalog;do if ! cmp "$tmp/$a.$k" "$tmp/$b.$k"; then echo "M144B2_R1_COMPARE_MISMATCH $k"; if [[ "$k" == schema || "$k" == roles ]]; then diff -u "$tmp/$a.$k" "$tmp/$b.$k" | head -n 80 || true; elif [[ "$k" == catalog ]]; then node -e 'const fs=require("node:fs"); const [a,b]=process.argv.slice(1).map(p=>JSON.parse(fs.readFileSync(p,"utf8"))); for(const k of Object.keys(a)){if(JSON.stringify(a[k])!==JSON.stringify(b[k])){console.log("CATALOG_GROUP_MISMATCH "+k);if(Array.isArray(a[k])&&Array.isArray(b[k])){let n=0;for(let i=0;i<Math.max(a[k].length,b[k].length)&&n<5;i++){if(JSON.stringify(a[k][i])!==JSON.stringify(b[k][i])){console.log(JSON.stringify({index:i,source:a[k][i],restored:b[k][i]}));n++;}}}}}' "$tmp/$a.$k" "$tmp/$b.$k"; fi; return 1; fi; done; }
history(){ db "$1" -c "select jsonb_agg(jsonb_build_object('version',version,'name',name,'sha256',encode(sha256(convert_to(array_to_string(statements,E'\\n'),'UTF8')),'hex'),'statement_count',cardinality(statements)) order by version) from supabase_migrations.schema_migrations" | node scripts/m144b2-backup-restore.mjs --verify-history; }
catalog(){ ctx "$1";db "$1" -f - < tests/m144b1-pg17-catalog.sql;db "$1" -f - < tests/m143s-residual-privilege-catalog.sql; }
mapfile -t baseline < <(node scripts/m144b2-r1-dependency-audit.mjs --baseline-paths)
mapfile -t packs < <(node scripts/m144b2-r1-dependency-audit.mjs --pack-paths)
[[ "${#baseline[@]}" == 14 && "${#packs[@]}" == 13 ]]
start source; source="$started"
root "$source" -f - < tests/m144b1-pg17-platform.sql
ctx "$source";db "$source" -c 'create schema extensions;'
for p in "${baseline[@]}";do db "$source" -f - < "$p";done
db "$source" -f - < tests/m143-upgrade-seed.sql
db "$source" -f - < tests/m144b2-recovery-seed.sql
node scripts/m144b2-backup-restore.mjs --emit-history | db "$source" -f -
observe "$source" baseline
# Pack 002 alone must fail specifically because pack 001's schema is missing, and roll back.
if { cat db/rehearsal/m144/pg17-migration-preamble.sql;cat "${packs[1]}"; } | db "$source" --single-transaction -f - > "$tmp/missing.log" 2>&1;then echo M144B2_R1_MISSING_DEPENDENCY_ACCEPTED;exit 1;fi
grep -Fq 'schema "m042_audit_prototype" does not exist' "$tmp/missing.log"
observe "$source" missing;compare baseline missing
echo M144B2_R1_MISSING_DEPENDENCY_ROLLBACK_PASS
{ cat db/rehearsal/m144/pg17-migration-preamble.sql;for p in "${packs[@]}";do cat "$p";done; } | db "$source" --single-transaction -f -
catalog "$source";history "$source";db "$source" -f - < tests/m144b2-r1-candidate-state.sql
observe "$source" candidate
# Replay is not idempotent. Must fail on exact existing schema and preserve every observed object/row.
if { cat db/rehearsal/m144/pg17-migration-preamble.sql;for p in "${packs[@]}";do cat "$p";done; } | db "$source" --single-transaction -f - > "$tmp/replay.log" 2>&1;then echo M144B2_R1_REPLAY_ACCEPTED;exit 1;fi
grep -Fq 'schema "m042_audit_prototype" already exists' "$tmp/replay.log"
observe "$source" replay;compare candidate replay
echo M144B2_R1_NONIDEMPOTENT_REPLAY_ROLLBACK_PASS
# Candidate backup, not historical baseline; exact role globals, no passwords.
guard "$source";docker exec "$source" pg_dump -U m144_fixture_root -d postgres --format=custom --no-password > "$tmp/candidate.dump"
[[ -s "$tmp/candidate.dump" ]];cp "$tmp/candidate.roles" "$tmp/globals.sql"
(cd "$tmp" && sha256sum candidate.dump globals.sql > candidate.sha256)
(cd "$tmp" && sha256sum --check --status candidate.sha256)
guard "$source";docker exec -i "$source" pg_restore --list < "$tmp/candidate.dump" > "$tmp/toc"
grep -Fq 'm140_counselor_private sessions' "$tmp/toc"
grep -Fq 'public m047_staff_sessions' "$tmp/toc"
# Independent target with only bootstrap role; restore exact globals as fixture superuser.
start restore; restored="$started"
[[ "$restored" != "$source" ]]
[[ "$(root "$restored" -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')")" == 0 ]]
[[ "$(grep -cx 'CREATE ROLE m144_fixture_root;' "$tmp/globals.sql")" == 1 ]]
sed '/^CREATE ROLE m144_fixture_root;$/d' "$tmp/globals.sql" | root "$restored" --single-transaction -f -
root "$restored" -c 'alter database postgres owner to postgres;'
ctx "$restored"
# pg_dump does not emit ALTER EXTENSION OWNER; restore would create pgcrypto as root.
# Preinstall the exact trusted extension as its original non-superuser owner.
extension_state(){ root "$1" -c "select e.extname||'|'||e.extversion||'|'||n.nspname||'|'||pg_get_userbyid(e.extowner) from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto'"; }
[[ "$(extension_state "$source")" == 'pgcrypto|1.3|extensions|postgres' ]]
[[ -z "$(extension_state "$restored")" ]]
db "$restored" --single-transaction -c "create schema extensions authorization postgres; create extension pgcrypto with schema extensions version '1.3';"
[[ "$(extension_state "$restored")" == "$(extension_state "$source")" ]]
# Exactly one precreated schema entry skipped; all ACLs and other archive entries retained.
[[ "$(grep -Ec '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - extensions postgres$' "$tmp/toc")" == 1 ]]
sed -E '/^[0-9]+; [0-9]+ [0-9]+ SCHEMA - extensions postgres$/s/^/;/' "$tmp/toc" > "$tmp/restore.toc"
guard "$restored";docker exec -i "$restored" sh -c 'umask 077; cat > /tmp/jg-restore.toc' < "$tmp/restore.toc"
(cd "$tmp" && sha256sum --check --status candidate.sha256)
guard "$restored";docker exec -i "$restored" pg_restore -U m144_fixture_root -d postgres --no-password --exit-on-error --single-transaction --use-list=/tmp/jg-restore.toc < "$tmp/candidate.dump"
[[ "$(extension_state "$restored")" == "$(extension_state "$source")" ]]
echo M144B2_R1_EXTENSION_OWNER_RESTORE_PASS
observe "$restored" restored;compare candidate restored
catalog "$restored";history "$restored"
db "$restored" -f - < tests/m144b2-r1-restored-lifecycle.sql
observe "$restored" afterprobe;compare candidate afterprobe
echo M144B2_R1_CANDIDATE_RESTORE_EXACT_STATE_PASS
# Real restore failure after DDL begins: independent empty DB with conflicting table.
start failed; failed="$started"
sed '/^CREATE ROLE m144_fixture_root;$/d' "$tmp/globals.sql" | root "$failed" --single-transaction -f -
root "$failed" -c 'alter database postgres owner to postgres; create table public.teachers(id integer);'
observe "$failed" failbefore
if docker exec -i "$failed" pg_restore -U m144_fixture_root -d postgres --no-password --exit-on-error --single-transaction < "$tmp/candidate.dump" > "$tmp/restorefail.log" 2>&1;then echo M144B2_R1_CONFLICT_RESTORE_ACCEPTED;exit 1;fi
grep -Fq 'relation "teachers" already exists' "$tmp/restorefail.log"
observe "$failed" failafter;compare failbefore failafter
echo M144B2_R1_RESTORE_CONFLICT_ATOMIC_ROLLBACK_PASS
observe "$source" sourcefinal;compare candidate sourcefinal
catalog "$source"
echo M144B2_R1_FINAL_CANDIDATE_RECOVERY_PASS_HOSTED_BLOCKED
 "$tmp/toc")" == 1 ]]
sed -E '/^[0-9]+; [0-9]+ [0-9]+ SCHEMA - extensions postgres$/s/^/;/' "$tmp/toc" > "$tmp/restore.toc"
guard "$restored";docker exec -i "$restored" sh -c 'umask 077; cat > /tmp/jg-restore.toc' < "$tmp/restore.toc"
(cd "$tmp" && sha256sum --check --status candidate.sha256)
guard "$restored";docker exec -i "$restored" pg_restore -U m144_fixture_root -d postgres --no-password --exit-on-error --single-transaction --use-list=/tmp/jg-restore.toc < "$tmp/candidate.dump"
[[ "$(extension_state "$restored")" == "$(extension_state "$source")" ]]
echo M144B2_R1_EXTENSION_OWNER_RESTORE_PASS
observe "$restored" restored;compare candidate restored
catalog "$restored";history "$restored"
db "$restored" -f - < tests/m144b2-r1-restored-lifecycle.sql
observe "$restored" afterprobe;compare candidate afterprobe
echo M144B2_R1_CANDIDATE_RESTORE_EXACT_STATE_PASS
# Real restore failure after DDL begins: independent empty DB with conflicting table.
start failed; failed="$started"
sed '/^CREATE ROLE m144_fixture_root;$/d' "$tmp/globals.sql" | root "$failed" --single-transaction -f -
root "$failed" -c 'alter database postgres owner to postgres; create table public.teachers(id integer);'
observe "$failed" failbefore
if docker exec -i "$failed" pg_restore -U m144_fixture_root -d postgres --no-password --exit-on-error --single-transaction < "$tmp/candidate.dump" > "$tmp/restorefail.log" 2>&1;then echo M144B2_R1_CONFLICT_RESTORE_ACCEPTED;exit 1;fi
grep -Fq 'relation "teachers" already exists' "$tmp/restorefail.log"
observe "$failed" failafter;compare failbefore failafter
echo M144B2_R1_RESTORE_CONFLICT_ATOMIC_ROLLBACK_PASS
observe "$source" sourcefinal;compare candidate sourcefinal
catalog "$source"
echo M144B2_R1_FINAL_CANDIDATE_RECOVERY_PASS_HOSTED_BLOCKED
