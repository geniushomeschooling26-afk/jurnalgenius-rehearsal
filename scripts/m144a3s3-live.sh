#!/usr/bin/env bash
# S3: synthetic-only real Auth + separate clean application DB. Never hosted.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ "${GITHUB_REPOSITORY:-}" == geniushomeschooling26-afk/jurnalgenius-rehearsal ]] || { echo M144S3_REPOSITORY_GUARD; exit 1; }
[[ "${GITHUB_ACTIONS:-}" == true && "$(git branch --show-current)" == feat/counselor-report-foundation ]] || { echo M144S3_CI_BRANCH_GUARD; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo M144S3_DIRTY_TREE_GUARD; git status --short; exit 1; }
for v in SUPABASE_URL SUPABASE_SECRET_KEY SUPABASE_SERVICE_ROLE_KEY SUPABASE_ACCESS_TOKEN DATABASE_URL PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PGSERVICE PGSERVICEFILE VERCEL_ENV VERCEL_TOKEN; do
 [[ -z "${!v:-}" ]] || { echo "M144S3_HOSTED_ENV_FORBIDDEN $v"; exit 1; }
done
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]]
tmp="$(mktemp -d)"
suffix="$(openssl rand -hex 6)"
net="jg-m144s3-net-$suffix"
adb="jg-m144s3-authdb-$suffix"
jdb="jg-m144s3-appdb-$suffix"
auth="jg-m144s3-auth-$suffix"
rest="jg-m144s3-rest-$suffix"
cleanup(){
 for c in "$rest" "$auth" "$jdb" "$adb"; do docker rm -f "$c" >/dev/null 2>&1 || true; done
 docker network rm "$net" >/dev/null 2>&1 || true
 rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Exact reviewed registry digests AND linux/amd64 image IDs from passing S3 run.
resolve_image(){
 local key="$1" ref metadata="$tmp/$1-image.json" id
 ref="$(node scripts/m144a3s3f-image-lock.mjs "$key" reference)"
 docker pull --platform linux/amd64 "$ref" >/dev/null
 docker image inspect "$ref" > "$metadata"
 id="$(node scripts/m144a3s3f-image-lock.mjs "$key" verify < "$metadata")"
 printf 'M144S3F_IMAGE_LOCK_PASS %s %s %s\n' "$key" "$ref" "$id" >&2
 printf '%s\n' "$id"
}
pg_image="$(resolve_image pg)"
auth_image="$(resolve_image auth)"
rest_image="$(resolve_image rest)"
docker network create --driver bridge --internal "$net" >/dev/null
[[ "$(docker network inspect --format '{{.Internal}}' "$net")" == true ]]
guard(){
 local c="$1" image="$2"
 [[ "$(docker inspect --format '{{.Image}}|{{.HostConfig.NetworkMode}}|{{.HostConfig.AutoRemove}}|{{len .HostConfig.PortBindings}}|{{.HostConfig.Privileged}}' "$c")" == "$image|$net|true|0|false" ]]
}
waitdb(){
 local c="$1" user="$2"
 for i in $(seq 1 90); do
  if [[ "$(docker exec "$c" cat /proc/1/comm 2>/dev/null || true)" == postgres ]] && [[ "$(docker exec "$c" psql -X -qAt -U "$user" -d postgres -c 'select 1' 2>/dev/null || true)" == 1 ]]; then return 0; fi
  sleep 1
 done
 echo M144S3_DB_NOT_READY; return 1
}
# No database port mappings, no bind mounts, no school data.
authdbpass="$(openssl rand -hex 24)"
docker run -d --rm --network "$net" --network-alias m144s3-authdb --name "$adb" -e POSTGRES_PASSWORD="$authdbpass" "$pg_image" >/dev/null
guard "$adb" "$pg_image"
waitdb "$adb" postgres
docker exec -i "$adb" psql -X -q -U postgres -d postgres -v ON_ERROR_STOP=1 <<SQL
create role supabase_auth_admin noinherit createrole login noreplication password '$authdbpass';
create schema auth authorization supabase_auth_admin;
grant create on database postgres to supabase_auth_admin;
alter role supabase_auth_admin set search_path=auth;
create role supabase_admin login createrole createdb replication bypassrls;
SQL
export JG_S3_TMP="$tmp" JG_S3_AUTH_DB_PASSWORD="$authdbpass"
export JG_S3_REST_SECRET="$(openssl rand -hex 32)"
node scripts/m144a3s3-live.mjs --prepare
unset JG_S3_AUTH_DB_PASSWORD authdbpass
docker run -d --rm --network "$net" --network-alias m144s3-auth --name "$auth" --env-file "$tmp/auth.env" "$auth_image" >/dev/null
guard "$auth" "$auth_image"
# Separate JurnalGenius database: exact clean pack, non-superuser PG17 platform fixture.
docker run -d --rm --network "$net" --network-alias m144s3-appdb --name "$jdb" -e POSTGRES_USER=m144_fixture_root -e POSTGRES_DB=postgres -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" "$pg_image" >/dev/null
guard "$jdb" "$pg_image"
waitdb "$jdb" m144_fixture_root
root(){ docker exec -i "$jdb" psql -X -qAt -U m144_fixture_root -d postgres -v ON_ERROR_STOP=1 "$@"; }
db(){ docker exec -i "$jdb" psql -X -qAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
root -f - < tests/m144b1-pg17-platform.sql
db -c 'create schema extensions;'
[[ "$(db -c "select current_user='postgres' and not rolsuper and current_setting('server_version_num')::int/10000=17 from pg_roles where rolname=current_user")" == t ]]
n=0
for f in supabase/migrations/*.sql; do db -f - < "$f" >/dev/null; n=$((n+1)); done
[[ "$n" == 14 ]]
packs=(db/rehearsal/m143/0*.sql)
[[ "${#packs[@]}" == 13 ]]
{ cat db/rehearsal/m144/pg17-migration-preamble.sql; cat "${packs[@]}"; } | db --single-transaction -f - >/dev/null
db -f - < tests/m143-clean-catalog.sql >/dev/null
db -f - < tests/m143s-residual-privilege-catalog.sql >/dev/null
[[ "$(db -c 'select count(*) from public.students')" == 0 ]]
echo 'M144S3_APP_DB_READY 14 baseline / 13 clean packs / zero students'
restpass="$(openssl rand -hex 24)"
db -c "create role m144s3_authenticator login noinherit password '$restpass'; grant anon,authenticated,service_role to m144s3_authenticator;"
docker run -d --rm --network "$net" --network-alias m144s3-rest --name "$rest" -e "PGRST_DB_URI=postgres://m144s3_authenticator:$restpass@m144s3-appdb:5432/postgres" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e "PGRST_JWT_SECRET=$JG_S3_REST_SECRET" -e PGRST_SERVER_PORT=3001 "$rest_image" >/dev/null
guard "$rest" "$rest_image"
unset restpass
export JG_S3_AUTH_IP="$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$auth")"
export JG_S3_REST_IP="$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$rest")"
export JG_S3_APP_PG="$jdb"
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 1 -keyout "$tmp/tls.key" -out "$tmp/tls.crt" -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1,DNS:localhost' >/dev/null 2>&1
NODE_EXTRA_CA_CERTS="$tmp/tls.crt" node scripts/m144a3s3-live.mjs
echo 'M144S3_REAL_PROVIDER_REHEARSAL_COMPLETE'
