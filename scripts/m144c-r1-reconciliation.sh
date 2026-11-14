#!/usr/bin/env bash
# Disposable local Docker only. Never use hosted SQL or backup endpoints.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ "$GITHUB_ACTIONS" == true && "$GITHUB_REPOSITORY" == geniushomeschooling26-afk/jurnalgenius-rehearsal && "$GITHUB_REF" == refs/heads/feat/counselor-report-foundation && "$JG_M144C_R1" == synthetic-only ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" && -z "$(git status --porcelain)" ]]
for v in SUPABASE_URL SUPABASE_SECRET_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD DATABASE_URL PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGSERVICE PGSERVICEFILE VERCEL_TOKEN VERCEL_ENV DOCKER_HOST DOCKER_CONTEXT; do
 [[ -z "${!v:-}" ]] || { echo "M144C_R1_FORBIDDEN_ENV $v";exit 1; }
done
node scripts/m144c-r1-checkpoint.mjs --check
image='postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929'
imageid='sha256:50903ccdcab597707a1f61c7ae016a06b0b548da53a6f7ad716d56b072bedba0'
docker pull --platform linux/amd64 "$image" >/dev/null
[[ "$(docker image inspect --format '{{.Id}}' "$image")" == "$imageid" ]]
tmp="$(mktemp -d)"; containers=()
cleanup(){ local rc=$?; for c in "${containers[@]}"; do docker rm -f "$c" >/dev/null 2>&1 || true; done; rm -rf "$tmp"; if [[ $rc == 0 ]];then for c in "${containers[@]}";do if docker inspect "$c" >/dev/null 2>&1;then exit 1;fi;done; [[ ! -e "$tmp" ]] || exit 1;echo M144C_R1_DISPOSABLE_CLEANUP_PASS;fi; }
trap cleanup EXIT
guard(){ [[ "$1" =~ ^jg-m144cr1-(source|restore|failed)-[a-f0-9]{10}$ ]]; [[ "$(docker inspect --format '{{.Image}}|{{.HostConfig.NetworkMode}}|{{.HostConfig.AutoRemove}}|{{len .HostConfig.PortBindings}}' "$1")" == "$imageid|none|true|0" ]]; }
root(){ local c="$1";shift;guard "$c";docker exec -i "$c" psql -X -qAt -U m144_fixture_root -d postgres -v ON_ERROR_STOP=1 "$@"; }
db(){ local c="$1";shift;guard "$c";docker exec -i "$c" psql -X -qAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
start(){ local kind="$1" c ready=0;c="jg-m144cr1-$kind-$(openssl rand -hex 5)";containers+=("$c");docker run -d --rm --network none --platform linux/amd64 --name "$c" -e POSTGRES_USER=m144_fixture_root -e POSTGRES_DB=postgres -e POSTGRES_PASSWORD="local-$(openssl rand -hex 24)" "$image" >/dev/null;guard "$c";for i in $(seq 1 90);do if [[ "$(docker exec "$c" cat /proc/1/comm 2>/dev/null || true)" == postgres ]] && [[ "$(root "$c" -c 'select 1' 2>/dev/null || true)" == 1 ]];then ready=1;break;fi;sleep .5;done;[[ "$ready" == 1 ]];started="$c"; }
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
compare(){ local a="$1" b="$2";for k in schema roles data catalog;do if ! cmp "$tmp/$a.$k" "$tmp/$b.$k"; then echo "M144C_R1_COMPARE_MISMATCH $k"; if [[ "$k" == schema || "$k" == roles ]]; then diff -u "$tmp/$a.$k" "$tmp/$b.$k" | head -n 80 || true; elif [[ "$k" == catalog ]]; then node -e 'const fs=require("node:fs"); const [a,b]=process.argv.slice(1).map(p=>JSON.parse(fs.readFileSync(p,"utf8"))); for(const k of Object.keys(a)){if(JSON.stringify(a[k])!==JSON.stringify(b[k])){console.log("CATALOG_GROUP_MISMATCH "+k);if(Array.isArray(a[k])&&Array.isArray(b[k])){let n=0;for(let i=0;i<Math.max(a[k].length,b[k].length)&&n<5;i++){if(JSON.stringify(a[k][i])!==JSON.stringify(b[k][i])){console.log(JSON.stringify({index:i,source:a[k][i],restored:b[k][i]}));n++;}}}}}' "$tmp/$a.$k" "$tmp/$b.$k"; fi; return 1; fi; done; }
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
# Additional synthetic master must exist before candidate master barrier is installed.
db "$source" -c "insert into public.teachers(id,code,name) values('10000000-0000-4000-8000-000000000191','m144c-r1-t','Synthetic independent teacher');"
db "$source" -f - < tests/m144b2-recovery-seed.sql
node scripts/m144b2-backup-restore.mjs --emit-history | db "$source" -f -
observe "$source" baseline

{ cat db/rehearsal/m144/pg17-migration-preamble.sql;for p in "${packs[@]}";do cat "$p";done; } | db "$source" --single-transaction -f -
catalog "$source";history "$source"
db "$source" -f - < tests/m144b2-r1-candidate-state.sql
db "$source" -f - < tests/m144b3-recovery-fixture.sql
db "$source" -f - < tests/m144c-r1-seed.sql
observe "$source" backup
guard "$source";docker exec "$source" pg_dump -U m144_fixture_root -d postgres --format=custom --no-password > "$tmp/candidate.dump"
cp "$tmp/backup.roles" "$tmp/globals.sql"
(cd "$tmp" && sha256sum candidate.dump globals.sql > candidate.sha256)
guard "$source";docker exec -i "$source" pg_restore --list < "$tmp/candidate.dump" > "$tmp/toc"
# Capture post-backup authoritative state from source, not restored DB.
db "$source" -f - < tests/m144c-r1-authoritative-change.sql > "$tmp/source-state.json"
observe "$source" postbackup
archive="$(sha256sum "$tmp/candidate.dump" | cut -d' ' -f1)"
run="$(openssl rand -hex 32)"
openssl rand -out "$tmp/checkpoint.key" 32
node scripts/m144c-r1-checkpoint.mjs --issue "$tmp/checkpoint.json" "$tmp/checkpoint.key" "$archive" "$run" "$tmp/source-state.json"
echo M144C_R1_AUTHORITATIVE_CHECKPOINT_CREATED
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

# Stale restore must actually expose old access before reconciliation (all probes rollback).
db "$restored" <<'SQL'
begin;
set local role service_role;
do $hazard$
declare v jsonb;
begin
 if public.m138_lookup_staff('oidc:'||repeat('a',64)) is null or (public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('c',64))->>'issued')::boolean is distinct from true or (public.m143_teacher_session('issue','m144c.changed','scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86),repeat('c',64))->>'issued')::boolean is distinct from true then raise exception 'M144C_R1_HAZARD_CREDENTIAL';end if;
 v:=public.m141_read(repeat('c',64),'detail','2026-01-01','20000000-0000-4000-8000-000000000143',null);if jsonb_array_length(v->'rows') is distinct from 1 then raise exception 'M144C_R1_HAZARD_GRANT';end if;
 v:=public.m143_teacher_read(repeat('b',64),'roster','2026-01-01','30000000-0000-4000-8000-000000001433',null,null);if jsonb_array_length(v->'rows') is distinct from 1 then raise exception 'M144C_R1_HAZARD_ASSIGNMENT';end if;
end;$hazard$;
rollback;
SQL
echo M144C_R1_STALE_IDENTITY_CREDENTIAL_GRANT_HAZARD_PASS
reconcile(){ local checkpoint="$1" fault="$2";guard "$restored";node scripts/m144c-r1-checkpoint.mjs --verify "$checkpoint" "$tmp/checkpoint.key" "$archive" "$run" > "$tmp/validated.json" || return 1;db "$restored" --single-transaction -v inject_failure="$fault" -f - < tests/m144c-r1-reconcile.sql; }
# Actual orchestration rejects absent, tampered, stale and wrong archive checkpoint before SQL.
if reconcile "$tmp/missing.json" false > "$tmp/reject.log" 2>&1;then exit 1;fi
node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync(process.argv[1]));x.body.state.staffDisabled=[];fs.writeFileSync(process.argv[2],JSON.stringify(x));' "$tmp/checkpoint.json" "$tmp/tampered.json"
if reconcile "$tmp/tampered.json" false > "$tmp/reject.log" 2>&1;then exit 1;fi
# Generate correctly signed but expired and foreign archive envelopes using same ephemeral issuer.
node --input-type=module -e 'import {readFileSync,writeFileSync} from "node:fs";import {issue} from "./scripts/m144c-r1-checkpoint.mjs";const [p,k,o]=process.argv.slice(1),x=JSON.parse(readFileSync(p)).body,key=readFileSync(k);writeFileSync(o+"-stale",JSON.stringify(issue({archive:x.archive,run:x.run,sourceState:x.state,createdAt:Date.now()-121000},key)));writeFileSync(o+"-wrong",JSON.stringify(issue({archive:"0".repeat(64),run:x.run,sourceState:x.state,createdAt:Date.now()},key)));' "$tmp/checkpoint.json" "$tmp/checkpoint.key" "$tmp/negative"
for p in "$tmp/negative-stale" "$tmp/negative-wrong";do if reconcile "$p" false > "$tmp/reject.log" 2>&1;then exit 1;fi;done
observe "$restored" rejected;compare restored rejected;guard "$restored"
echo M144C_R1_MISSING_STALE_INCONSISTENT_CHECKPOINT_REJECTED
if reconcile "$tmp/checkpoint.json" true > "$tmp/fault.log" 2>&1;then exit 1;fi
grep -Fq M144C_R1_INJECTED_AFTER_COUNSELOR "$tmp/fault.log"
observe "$restored" fault;compare restored fault;guard "$restored"
echo M144C_R1_ATOMIC_FAILURE_QUARANTINE_PASS
reconcile "$tmp/checkpoint.json" false
observe "$restored" reconciled
cmp "$tmp/restored.schema" "$tmp/reconciled.schema";cmp "$tmp/restored.roles" "$tmp/reconciled.roles";cmp "$tmp/restored.catalog" "$tmp/reconciled.catalog"
# No changes outside exact scoped authorization/session tables.
for k in restored reconciled;do grep -Ev '^(m042_audit_prototype.staff_identities|public.m047_staff_sessions|m140_counselor_private.accounts|m140_counselor_private.sessions|m140_counselor_private.grants|m143_teacher_private.accounts|m143_teacher_private.sessions|m143_teacher_private.assignments|m138_auth_private.m045_oidc_attempts)\|' "$tmp/$k.data" > "$tmp/$k.other";done
cmp "$tmp/restored.other" "$tmp/reconciled.other"
db "$restored" -f - < tests/m144c-r1-probes.sql
observe "$restored" probed;compare reconciled probed
reconcile "$tmp/checkpoint.json" false
observe "$restored" repeated;compare reconciled repeated
catalog "$restored";history "$restored";observe "$source" sourcefinal;compare postbackup sourcefinal
echo M144C_R1_FINAL_RECONCILIATION_PASS_HOSTED_BLOCKED
