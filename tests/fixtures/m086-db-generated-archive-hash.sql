-- M-086: CI-ONLY database-generated archive digest wrapper.
-- NEVER DEPLOY. Calls M-058's production-unsafe global SHARE table locks.
-- The underlying service_role-callable M-058 RPC REMAINS a bypass.
-- Hash uses PostgreSQL jsonb::text UTF-8, not Node canonical(snapshot).
begin;
create function public.m086_archive_with_db_digest(
  p_student_id uuid,p_month date,p_snapshot jsonb
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare v_hash text;
begin
  if p_student_id is null or p_month is null
    or p_month<>pg_catalog.date_trunc('month',p_month)::date
    or p_snapshot is null or pg_catalog.jsonb_typeof(p_snapshot)<>'object'
    or pg_catalog.octet_length(p_snapshot::text)>900000
  then
    return pg_catalog.jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');
  end if;
  -- Caller cannot supply p_hash here. Hash is computed by the DB within
  -- the same transaction as M-058 source validation and archive insertion.
  v_hash:=pg_catalog.encode(pg_catalog.sha256(
    pg_catalog.convert_to(p_snapshot::text,'UTF8')),'hex');
  return public.m058_multisource_archive_candidate(
    p_student_id,p_month,v_hash,p_snapshot);
end;
$fn$;

revoke all on function public.m086_archive_with_db_digest(uuid,date,jsonb)
  from public,anon,authenticated;
grant execute on function public.m086_archive_with_db_digest(uuid,date,jsonb)
  to service_role;
commit;
