-- M-085: CI-ONLY cross-runtime SHA-256 transport experiment. NEVER DEPLOY.
-- Verifies claimed hash of supplied UTF-8 text + JSONB equivalence.
-- It DOES NOT validate canonical serialization, which is the negative control.
begin;
create function public.m085_transport_digest_check(
  p_snapshot jsonb,p_serialized text,p_claimed_hash text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_decoded jsonb;
  v_digest text;
  v_bytes integer;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object'
    or octet_length(p_snapshot::text)>100000
    or p_serialized is null
    or octet_length(p_serialized)>100000
    or p_claimed_hash is null
    or p_claimed_hash !~ '^[a-f0-9]{64}$'
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  begin
    v_decoded := p_serialized::jsonb;
  exception when invalid_text_representation then
    return jsonb_build_object('success',false,'code','INVALID_SERIALIZED_JSON');
  end;

  if v_decoded is distinct from p_snapshot then
    return jsonb_build_object('success',false,'code','CONTENT_MISMATCH');
  end if;
  v_bytes:=octet_length(pg_catalog.convert_to(p_serialized,'UTF8'));
  v_digest:=encode(pg_catalog.sha256(pg_catalog.convert_to(p_serialized,'UTF8')),'hex');
  if v_digest is distinct from p_claimed_hash then
    return jsonb_build_object('success',false,'code','HASH_MISMATCH');
  end if;
  return jsonb_build_object('success',true,'hash',v_digest,'bytes',v_bytes,
    'canonicalEnforced',false);
end;
$fn$;
revoke all on function public.m085_transport_digest_check(jsonb,text,text)
  from public,anon,authenticated;
grant execute on function public.m085_transport_digest_check(jsonb,text,text)
  to service_role;
commit;
