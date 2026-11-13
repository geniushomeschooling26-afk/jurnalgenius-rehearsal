-- M-121: DISPOSABLE DOCKER-ONLY candidate, NEVER DEPLOY to school
-- Supabase, staging, or Production. Not a deployed migration.
-- Apply ONLY after existing M-112/M-113 fixtures in a private test DB.
-- Every PostgREST RPC invocation is a single PostgreSQL transaction.
begin;
do $pre$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
      where oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure)
    is distinct from 'm108_master_owner'
  then raise exception 'M121_NONBYPASSRLS_OWNER_REQUIRED' using errcode='23514';end if;
end;
$pre$;
set local role m108_master_owner;
create function m108_master_private.m121_master_bootstrap_for_staff(
  p_session_digest text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m121$
declare
  v_actor uuid;
  v_epoch bigint;
begin
  if p_session_digest is null
    or p_session_digest !~ '^[a-f0-9]{64}$' then return null;end if;
  -- Locks held until the entire RPC statement/transaction commits.
  -- Require an active revocable session, current role and auth epoch,
  -- plus BOTH global teacher/subject grants used by the master UI.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m107_master_global_grants g_teacher
    on g_teacher.staff_id=s.id and g_teacher.resource='teacher'
  join public.m107_master_global_grants g_subject
    on g_subject.staff_id=s.id and g_subject.resource='subject'
  where t.session_digest=p_session_digest
    and t.revoked_at is null
    and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g_teacher.grant_kind='manage'
    and g_subject.grant_kind='manage'
  for share of t,s,g_teacher,g_subject;
  if v_actor is null then return null;end if;

  -- Same transaction as locked staff+grants. Shared epoch version must be
  -- protected against a cooperating master writer's UPDATE.
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M121_MASTER_EPOCH_MISSING' using errcode='23514';
  end if;
  return jsonb_build_object(
    'actorId',v_actor,'role','academic_admin','masterEpoch',v_epoch
  );
end;
$m121$;
reset role;

-- Public adapter never runs as the postgres/BYPASSRLS owner.
create function public.m121_master_bootstrap_for_staff(p_session_digest text)
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m121$
  select m108_master_private.m121_master_bootstrap_for_staff(p_session_digest);
$m121$;
revoke all on function public.m121_master_bootstrap_for_staff(text)
  from public,anon,authenticated;
revoke all on function m108_master_private.m121_master_bootstrap_for_staff(text)
  from public,anon,authenticated;
grant execute on function m108_master_private.m121_master_bootstrap_for_staff(text)
  to service_role;
grant execute on function public.m121_master_bootstrap_for_staff(text)
  to service_role;

do $check$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
      where oid='m108_master_private.m121_master_bootstrap_for_staff(text)'::regprocedure)
    is distinct from 'm108_master_owner'
  then raise exception 'M121_OWNER_INVALID' using errcode='23514';end if;
  if (select prosecuritydefiner from (select prosecdef as prosecuritydefiner
      from pg_proc where oid='public.m121_master_bootstrap_for_staff(text)'::regprocedure) p)
  then raise exception 'M121_PUBLIC_DEFINER_FORBIDDEN' using errcode='23514';end if;
  if has_function_privilege('anon',
      'public.m121_master_bootstrap_for_staff(text)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m121_master_bootstrap_for_staff(text)','EXECUTE')
    or has_table_privilege('service_role',
      'public.m047_staff_sessions','SELECT')
    or has_any_column_privilege('service_role',
      'public.m082_master_epoch','UPDATE')
  then raise exception 'M121_PRIVILEGE_BOUNDARY_BROKEN' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
