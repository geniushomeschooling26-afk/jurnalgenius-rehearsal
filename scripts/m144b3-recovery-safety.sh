#!/usr/bin/env bash
# Disposable local Docker only. Never use hosted SQL or backup endpoints.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ "$GITHUB_ACTIONS" == true && "$GITHUB_REPOSITORY" == geniushomeschooling26-afk/jurnalgenius-rehearsal && "$GITHUB_REF" == refs/heads/feat/counselor-report-foundation && "$JG_M144B3" == synthetic-only ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" && -z "$(git status --porcelain)" ]]
for v in SUPABASE_URL SUPABASE_SECRET_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD DATABASE_URL PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGSERVICE PGSERVICEFILE VERCEL_TOKEN VERCEL_ENV DOCKER_HOST DOCKER_CONTEXT; do
 [[ -z "${!v:-}" ]] || { echo "M144B3_FORBIDDEN_ENV $v";exit 1; }
done
node scripts/m144b3-recovery-audit.mjs --check
image='postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929'
imageid='sha256:50903ccdcab597707a1f61c7ae016a06b0b548da53a6f7ad716d56b072bedba0'
docker pull --platform linux/amd64 "$image" >/dev/null
[[ "$(docker image inspect --format '{{.Id}}' "$image")" == "$imageid" ]]
tmp="$(mktemp -d)"; containers=()
cleanup(){ local rc=$?; for c in "${containers[@]}"; do docker rm -f "$c" >/dev/null 2>&1 || true; done; rm -rf "$tmp"; if [[ $rc == 0 ]];then for c in "${containers[@]}";do if docker inspect "$c" >/dev/null 2>&1;then exit 1;fi;done; [[ ! -e "$tmp" ]] || exit 1;echo M144B3_DISPOSABLE_CLEANUP_PASS;fi; }
trap cleanup EXIT
guard(){ [[ "$1" =~ ^jg-m144b3-(source|restore|failed)-[a-f0-9]{10}$ ]]; [[ "$(docker inspect --format '{{.Image}}|{{.HostConfig.NetworkMode}}|{{.HostConfig.AutoRemove}}|{{len .HostConfig.PortBindings}}' "$1")" == "$imageid|none|true|0" ]]; }
root(){ local c="$1";shift;guard "$c";docker exec -i "$c" psql -X -qAt -U m144_fixture_root -d postgres -v ON_ERROR_STOP=1 "$@"; }
db(){ local c="$1";shift;guard "$c";docker exec -i "$c" psql -X -qAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
start(){ local kind="$1" c ready=0;c="jg-m144b3-$kind-$(openssl rand -hex 5)";containers+=("$c");docker run -d --rm --network none --platform linux/amd64 --name "$c" -e POSTGRES_USER=m144_fixture_root -e POSTGRES_DB=postgres -e POSTGRES_PASSWORD="local-$(openssl rand -hex 24)" "$image" >/dev/null;guard "$c";for i in $(seq 1 90);do if [[ "$(docker exec "$c" cat /proc/1/comm 2>/dev/null || true)" == postgres ]] && [[ "$(root "$c" -c 'select 1' 2>/dev/null || true)" == 1 ]];then ready=1;break;fi;sleep .5;done;[[ "$ready" == 1 ]];started="$c"; }
ctx(){ [[ "$(db "$1" -c "select current_user='postgres' and session_user='postgres' and not rolsuper and rolcreaterole and rolcreatedb and rolbypassrls and current_setting('server_version_num')::int/10000=17 and current_setting('createrole_self_grant')='' from pg_roles where rolname=current_user")" == t ]]; }
normalize(){ sed -E '/^\\(un)?restrict /d'; }
schema(){ local c="$1";guard "$c";docker exec "$c" pg_dump -U m144_fixture_root -d postgres --schema-only --no-password > "$tmp/schema.raw";normalize < "$tmp/schema.raw" > "$tmp/schema.input";node scripts/m144b2-r1-dependency-audit.mjs --normalize-schema "$tmp/schema.input"; }
globals(){ guard "$1";docker exec "$1" pg_dumpall -U m144_fixture_root --roles-only --no-role-passwords --no-password | normalize; }
data(){ root "$1" <<'SQL'
select format('select %L||''|''||count(*)||''|''||encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb)::text,''UTF8'')),''hex'') from %I.%I r',n.nspname||'.'||c.relname,n.nspname,c.relname)
from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname not like 'pg_%' and n.nspname<>'information_schema' order by n.nspname,c.relname
\gexec
SQL
}
observe(){ local c="$1" prefix="$2";schema "$c" > "$tmp/$prefix.schema";globals "$c" > "$tmp/$prefix.roles";data "$c" > "$tmp/$prefix.data";db "$c" -f - < tests/m144b2-backup-catalog.sql > "$tmp/catalog.input";node scripts/m144b2-r1-dependency-audit.mjs --normalize-catalog "$tmp/catalog.input" > "$tmp/$prefix.catalog"; }
compare(){ local a="$1" b="$2";for k in schema roles data catalog;do if ! cmp "$tmp/$a.$k" "$tmp/$b.$k"; then echo "M144B3_COMPARE_MISMATCH $k"; if [[ "$k" == schema || "$k" == roles ]]; then diff -u "$tmp/$a.$k" "$tmp/$b.$k" | head -n 80 || true; elif [[ "$k" == catalog ]]; then node -e 'const fs=require("node:fs"); const [a,b]=process.argv.slice(1).map(p=>JSON.parse(fs.readFileSync(p,"utf8"))); for(const k of Object.keys(a)){if(JSON.stringify(a[k])!==JSON.stringify(b[k])){console.log("CATALOG_GROUP_MISMATCH "+k);if(Array.isArray(a[k])&&Array.isArray(b[k])){let n=0;for(let i=0;i<Math.max(a[k].length,b[k].length)&&n<5;i++){if(JSON.stringify(a[k][i])!==JSON.stringify(b[k][i])){console.log(JSON.stringify({index:i,source:a[k][i],restored:b[k][i]}));n++;}}}}}' "$tmp/$a.$k" "$tmp/$b.$k"; fi; return 1; fi; done; }
history(){ db "$1" -c "select jsonb_agg(jsonb_build_object('version',version,'name',name,'sha256',encode(sha256(convert_to(array_to_string(statements,E'\\n'),'UTF8')),'hex'),'statement_count',cardinality(statements)) order by version) from supabase_migrations.schema_migrations" | node scripts/m144b2-backup-restore.mjs --verify-history; }
catalog(){ ctx "$1";db "$1" -f - < tests/m144b1-pg17-catalog.sql;db "$1" -f - < tests/m143s-residual-privilege-catalog.sql; }
mapfile -t baseline < <(node -e 'console.log(require("./tests/fixtures/m144b2-r1-candidate-recovery.json").baselineMigrations.map(x=>x.path).join("\n"))')
mapfile -t packs < <(node -e 'console.log(require("./tests/fixtures/m144b2-r1-candidate-recovery.json").packs.map(x=>x.path).join("\n"))')
[[ "${#baseline[@]}" == 14 && "${#packs[@]}" == 13 ]]
start source; source="$started"
root "$source" -f - < tests/m144b1-pg17-platform.sql
ctx "$source";db "$source" -c 'create schema extensions;'
for p in "${baseline[@]}";do db "$source" -f - < "$p";done
db "$source" -f - < tests/m143-upgrade-seed.sql
db "$source" -f - < tests/m144b2-recovery-seed.sql
node scripts/m144b2-backup-restore.mjs --emit-history | db "$source" -f -
observe "$source" baseline

{ cat db/rehearsal/m144/pg17-migration-preamble.sql;for p in "${packs[@]}";do cat "$p";done; } | db "$source" --single-transaction -f -
catalog "$source";history "$source"
db "$source" -f - < tests/m144b2-r1-candidate-state.sql
db "$source" -f - < tests/m144b3-recovery-fixture.sql
observe "$source" backup
guard "$source";docker exec "$source" pg_dump -U m144_fixture_root -d postgres --format=custom --no-password > "$tmp/candidate.dump"
cp "$tmp/backup.roles" "$tmp/globals.sql"
(cd "$tmp" && sha256sum candidate.dump globals.sql > candidate.sha256)
guard "$source";docker exec -i "$source" pg_restore --list < "$tmp/candidate.dump" > "$tmp/toc"
# Simulate real revocation and consumption AFTER archive created.
db "$source" <<'SQL'
begin;
set local role service_role;
do $post$
begin
 if public.m138_revoke_staff_session(repeat('1',64)) is distinct from true or public.m138_resolve_staff_session(repeat('1',64)) is not null then raise exception 'M144B3_POST_STAFF';end if;
 if (public.m141_session('revoke',null,null,repeat('4',64))->>'revoked')::boolean is distinct from true or public.m141_read(repeat('4',64),'bootstrap',null,null,null) is not null then raise exception 'M144B3_POST_COUNSELOR';end if;
 if public.m138_consume_oidc_attempt(repeat('8',64),repeat('a',64)) is null or public.m138_consume_oidc_attempt(repeat('8',64),repeat('a',64)) is not null then raise exception 'M144B3_POST_ATTEMPT';end if;
end;$post$;
commit;
SQL
observe "$source" postbackup
echo M144B3_POST_BACKUP_REVOCATION_PASS
start restore;restored="$started"
[[ "$source" != "$restored" ]]
[[ "$(grep -cx 'CREATE ROLE m144_fixture_root;' "$tmp/globals.sql")" == 1 ]]
sed '/^CREATE ROLE m144_fixture_root;$/d' "$tmp/globals.sql" | root "$restored" --single-transaction -f -
root "$restored" -c 'alter database postgres owner to postgres;'
ctx "$restored"
extension_state(){ root "$1" -c "select e.extname||'|'||e.extversion||'|'||n.nspname||'|'||pg_get_userbyid(e.extowner) from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto'"; }
[[ "$(extension_state "$source")" == 'pgcrypto|1.3|extensions|postgres' ]]
db "$restored" --single-transaction -c "create schema extensions authorization postgres; create extension pgcrypto with schema extensions version '1.3';"
[[ "$(grep -Ec '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - extensions postgres$' "$tmp/toc")" == 1 ]]
sed -E '/^[0-9]+; [0-9]+ [0-9]+ SCHEMA - extensions postgres$/s/^/;/' "$tmp/toc" > "$tmp/restore.toc"
guard "$restored";docker exec -i "$restored" sh -c 'umask 077; cat > /tmp/jg-restore.toc' < "$tmp/restore.toc"
(cd "$tmp" && sha256sum --check --status candidate.sha256)
guard "$restored";docker exec -i "$restored" pg_restore -U m144_fixture_root -d postgres --no-password --exit-on-error --single-transaction --use-list=/tmp/jg-restore.toc < "$tmp/candidate.dump"
[[ "$(extension_state "$restored")" == "$(extension_state "$source")" ]]
observe "$restored" restored;compare backup restored
# Demonstrate the hazard without opening ingress: test RPCs only inside isolated DB, rollback consumption.
db "$restored" <<'SQL'
begin;
set local role service_role;
do $hazard$
begin
 if public.m138_resolve_staff_session(repeat('1',64)) is null or public.m141_read(repeat('4',64),'bootstrap',null,null,null) is null or public.m138_consume_oidc_attempt(repeat('8',64),repeat('a',64)) is null then raise exception 'M144B3_HAZARD_NOT_REPRODUCED';end if;
end;$hazard$;
rollback;
SQL
echo M144B3_RESTORED_STALE_STATE_HAZARD_REPRODUCED_ISOLATED
# Recovery evidence never exists before successful commit. Failure must preserve quarantine.
[[ ! -e "$tmp/recovery-evidence.json" ]]
if db "$restored" --single-transaction -v inject_failure=true -f - < tests/m144b3-recovery-barrier.sql > "$tmp/barrier-fault.log" 2>&1;then echo M144B3_FAULT_NOT_REJECTED;exit 1;fi
grep -Fq 'M144B3_INJECTED_AFTER_STAFF_REVOKE' "$tmp/barrier-fault.log"
observe "$restored" fault;compare restored fault
guard "$restored";[[ ! -e "$tmp/recovery-evidence.json" ]]
echo M144B3_BARRIER_FAILURE_ROLLBACK_QUARANTINE_PASS
db "$restored" --single-transaction -v inject_failure=false -f - < tests/m144b3-recovery-barrier.sql
# Verify committed state via a new connection, not transaction-local result.
guard "$restored"
db "$restored" -c "select jsonb_build_object('kind','SYNTHETIC_RECOVERY_BARRIER_V1','barrierCommitted',true,'staffRemaining',(select count(*) from public.m047_staff_sessions where revoked_at is null),'counselorRemaining',(select count(*) from m140_counselor_private.sessions where revoked_at is null),'attemptsRemaining',(select count(*) from m138_auth_private.m045_oidc_attempts),'writerHoldsClosed',(select not writes_open from m140_counselor_private.control where singleton) and (select not enabled from m140_counselor_private.admin_control where singleton) and (select not enabled from m143_sheet_private.control where singleton),'targetIsolated',true)" > "$tmp/recovery-evidence.json"
node scripts/m144b3-recovery-audit.mjs --evidence "$tmp/recovery-evidence.json"
# All prior session rows retained, only revocation fields change; other table data unchanged except attempts.
observe "$restored" reconciled
cmp "$tmp/restored.schema" "$tmp/reconciled.schema";cmp "$tmp/restored.roles" "$tmp/reconciled.roles";cmp "$tmp/restored.catalog" "$tmp/reconciled.catalog"
grep -Ev '^(public.m047_staff_sessions|m140_counselor_private.sessions|m138_auth_private.m045_oidc_attempts)\|' "$tmp/restored.data" > "$tmp/other.before"
grep -Ev '^(public.m047_staff_sessions|m140_counselor_private.sessions|m138_auth_private.m045_oidc_attempts)\|' "$tmp/reconciled.data" > "$tmp/other.after"
cmp "$tmp/other.before" "$tmp/other.after"
[[ "$(db "$restored" -c 'select count(*) from public.m047_staff_sessions')" == 4 ]]
[[ "$(db "$restored" -c 'select count(*) from m140_counselor_private.sessions')" == 3 ]]
# Repeat recovery barrier must be idempotent and preserve revocation timestamps.
db "$restored" --single-transaction -v inject_failure=false -f - < tests/m144b3-recovery-barrier.sql
observe "$restored" repeated;compare reconciled repeated
db "$restored" -f - < tests/m144b3-recovery-probes.sql
observe "$restored" afterprobe;compare reconciled afterprobe
catalog "$restored";history "$restored"
observe "$source" sourcefinal;compare postbackup sourcefinal
echo M144B3_FINAL_RECOVERY_SAFETY_PASS_HOSTED_BLOCKED
