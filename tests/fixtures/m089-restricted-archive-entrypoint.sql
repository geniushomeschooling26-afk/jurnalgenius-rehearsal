-- M-089: CI-ONLY archive entrypoint privilege isolation NEGATIVE CONTROL.
-- NEVER DEPLOY. All three existing archive RPCs still call M-058 global locks.
-- SECURITY DEFINER owner is test postgres superuser: NEVER copy to Production.
begin;
create function public.m089_guarded_archive_boundary(
  p_student_id uuid,p_month date,p_snapshot jsonb
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp
as $fn$
begin
  -- Only callable with a Docker-local service_role JWT. This does NOT
  -- authenticate real school staff or guarantee full source provenance.
  return public.m088_archive_with_metadata_guard(
    p_student_id,p_month,p_snapshot);
end;
$fn$;

revoke all on function public.m089_guarded_archive_boundary(uuid,date,jsonb)
  from public,anon,authenticated;
grant execute on function public.m089_guarded_archive_boundary(uuid,date,jsonb)
  to service_role;

-- Deny direct raw and intermediate routes; keep them callable only by
-- the fixture owner via M-089's strictly test-only SECURITY DEFINER body.
revoke execute on function public.m058_multisource_archive_candidate(uuid,date,text,jsonb)
  from service_role;
revoke execute on function public.m086_archive_with_db_digest(uuid,date,jsonb)
  from service_role;
revoke execute on function public.m088_archive_with_metadata_guard(uuid,date,jsonb)
  from service_role;

-- Deny bypass through REST direct table INSERT. service_role retains SELECT
-- to inspect synthetic archives; no UPDATE or DELETE were ever granted.
revoke insert on public.student_report_draft_archives from service_role;
commit;

-- The PostgREST container was started earlier by M-077: explicitly refresh
-- schema cache to expose M-089's new RPC immediately after installation.
notify pgrst, 'reload schema';
