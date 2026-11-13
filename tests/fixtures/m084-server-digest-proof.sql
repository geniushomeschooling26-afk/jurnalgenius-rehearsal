-- M-084: CI-ONLY proof of PostgreSQL-computed SHA-256, NOT a migration.
-- Demonstrates why a 64-character caller-supplied hash is not provenance.
-- Uses PostgreSQL 16 jsonb::text bytes; NOT parity with JS canonical().
begin;
create function public.m084_postgres_snapshot_digest(
  p_snapshot jsonb,p_claimed_hash text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $func$
declare
  v_serialized text;
  v_hash text;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
    or octet_length(p_snapshot::text)>100000
  then
    return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;

  -- Hash input is produced by PostgreSQL, not supplied by an untrusted caller.
  -- This is a test-only serialization: jsonb::text does NOT match the
  -- application Node canonical(snapshot) byte-for-byte.
  v_serialized:=p_snapshot::text;
  v_hash:=encode(pg_catalog.sha256(pg_catalog.convert_to(v_serialized,'UTF8')),'hex');

  if p_claimed_hash is not null and p_claimed_hash is distinct from v_hash
  then
    return jsonb_build_object('success',false,'code','HASH_MISMATCH');
  end if;

  return jsonb_build_object(
    'success',true,
    'hash',v_hash,
    'serialized',v_serialized,
    'bytes',octet_length(pg_catalog.convert_to(v_serialized,'UTF8')),
    'encoding','postgresql16-jsonb-text'
  );
end;
$func$;

revoke all on function public.m084_postgres_snapshot_digest(jsonb,text)
  from public,anon,authenticated;
grant execute on function public.m084_postgres_snapshot_digest(jsonb,text)
  to service_role;
commit;
