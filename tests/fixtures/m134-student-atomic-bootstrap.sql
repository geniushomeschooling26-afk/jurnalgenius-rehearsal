-- M-134 DISPOSABLE DOCKER-ONLY. NEVER DEPLOY to school Supabase,
-- hosted Preview, staging or Production. Not a migration.
-- Identity-only student bootstrap. Install after M-129, before M-130.
-- No synthetic seed, hold parameter, scope expansion or student mutation.
begin;
do $pre$
begin
  if to_regprocedure('public.m129_scoped_student_list(text,uuid,integer,integer)') is null
     or to_regprocedure('public.m121_master_bootstrap_for_staff(text)') is null
     or not exists(select 1 from pg_roles where rolname='m124_student_owner'
       and not rolcanlogin and not rolsuper and not rolbypassrls)
  then raise exception 'M134_REQUIRES_RESTRICTED_STUDENT_OWNER' using errcode='23514';end if;
end;
$pre$;
-- Reuse existing restricted owner, schema, SELECT and lock-only RLS
-- policies established in M-124. No additional table privileges.
set local role m124_student_owner;
create function m124_student_private.m134_student_bootstrap_for_staff(
  p_session_digest text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m134$
declare v_actor uuid;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
  then return null;end if;
  -- Identity proof only: session, live role and authorization epoch.
  -- No teacher/subject grant; no source master epoch or student row access.
  -- Row locks serialize revocation and role/status changes with this proof.
  select t.staff_id into v_actor
    from public.m047_staff_sessions t
    join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    where t.session_digest=p_session_digest
      and t.revoked_at is null and t.expires_at>clock_timestamp()
      and s.active=true and s.role='academic_admin'
      and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    for share of t,s;
  if v_actor is null then return null;end if;
  return jsonb_build_object('actorId',v_actor,'role','academic_admin');
end;
$m134$;
reset role;
-- The public PostgREST adapter is invoker-only and server-role restricted.
create function public.m134_student_bootstrap_for_staff(p_session_digest text)
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m134_wrapper$
  select m124_student_private.m134_student_bootstrap_for_staff(p_session_digest);
$m134_wrapper$;
revoke all on function public.m134_student_bootstrap_for_staff(text)
  from public,anon,authenticated;
revoke all on function m124_student_private.m134_student_bootstrap_for_staff(text)
  from public,anon,authenticated;
grant execute on function public.m134_student_bootstrap_for_staff(text) to service_role;
grant execute on function m124_student_private.m134_student_bootstrap_for_staff(text) to service_role;
do $check$
begin
  if (select pg_get_userbyid(proowner) from pg_proc where
      oid='m124_student_private.m134_student_bootstrap_for_staff(text)'::regprocedure)
      is distinct from 'm124_student_owner'
    or not (select prosecdef from pg_proc where
      oid='m124_student_private.m134_student_bootstrap_for_staff(text)'::regprocedure)
    or (select prosecdef from pg_proc where
      oid='public.m134_student_bootstrap_for_staff(text)'::regprocedure)
    or has_function_privilege('anon','public.m134_student_bootstrap_for_staff(text)','EXECUTE')
    or has_function_privilege('authenticated','public.m134_student_bootstrap_for_staff(text)','EXECUTE')
    or has_function_privilege('anon','m124_student_private.m134_student_bootstrap_for_staff(text)','EXECUTE')
    or has_function_privilege('authenticated','m124_student_private.m134_student_bootstrap_for_staff(text)','EXECUTE')
    or has_table_privilege('service_role','public.m047_staff_sessions','SELECT')
    or has_table_privilege('service_role','public.m049_staff_student_scopes','SELECT')
    or has_table_privilege('service_role','public.m124_student_create_grants','SELECT')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M134_PRIVILEGE_BOUNDARY_BROKEN' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
