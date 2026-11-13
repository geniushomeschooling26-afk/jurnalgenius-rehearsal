-- M-123 DOCKER-ONLY: fulfill dormant M-116 master list RPC with one
-- PostgreSQL transaction. NEVER DEPLOY on school, staging or Production.
-- Run only AFTER M-113, M-121; BEFORE M-122 revokes synthetic sessions/grant.
begin;
do $m123_pre$
begin
  if to_regprocedure('m108_master_private.m121_master_bootstrap_for_staff(text)') is null
     or to_regprocedure('public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text,integer)') is null
  then raise exception 'M123_REQUIRES_M121_AND_M113'
    using errcode='23514';end if;
  if (select pg_get_userbyid(proowner) from pg_proc
      where oid='m108_master_private.m121_master_bootstrap_for_staff(text)'::regprocedure)
      is distinct from 'm108_master_owner'
  then raise exception 'M123_REQUIRE_RESTRICTED_MASTER_OWNER'
    using errcode='23514';end if;
  if not exists(select 1 from public.m107_master_global_grants
      where staff_id='47000000-0000-4000-8000-000000000001'::uuid
      and resource='subject' and grant_kind='manage')
  then raise exception 'M123_EXPECT_M111_RESTORED_GRANT'
    using errcode='23514';end if;
  if (select count(*) from public.m047_staff_sessions t
      join m042_audit_prototype.staff_identities s on s.id=t.staff_id
      where t.session_digest in (
        '7d13815f57f907737de9f172898b34a2eecef87b1aa720a150a4f9bf358c2bf4',
        'fb44acbe435e324907a109beb0c5b9b44adf64a058de7200cb3b131b3d2ece9c')
        and t.revoked_at is null and t.expires_at>clock_timestamp()
        and s.active and s.role='academic_admin'
        and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch)<>2
  then raise exception 'M123_EXPECT_M113_FRESH_SESSIONS'
    using errcode='23514';end if;
  -- M-111 intentionally inserts a noncanonical uppercase legacy record.
  -- Only synthetic Docker codes are normalized, never school data.
  if not exists(select 1 from public.teachers where code<>lower(code))
    or not exists(select 1 from public.subjects where code<>lower(code))
  then raise exception 'M123_EXPECT_LEGACY_NONCANONICAL_FIXTURE'
    using errcode='23514';end if;
end;
$m123_pre$;

-- Explicit synthetic fixture adaptation AFTER M-111 historical collision
-- tests. Existing casefold UNIQUE indexes guarantee no new duplicate codes.
update public.teachers set code=lower(code),updated_at=clock_timestamp()
 where code<>lower(code);
update public.subjects set code=lower(code),updated_at=clock_timestamp()
 where code<>lower(code);
do $m123_clean$
begin
  if exists(select 1 from public.teachers where
    code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60
    or name<>btrim(name) or length(name) not between 3 and 80)
  or exists(select 1 from public.subjects where
    code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60
    or name<>btrim(name) or length(name) not between 2 and 100)
  then raise exception 'M123_FIXTURE_DATA_NOT_CANONICAL'
    using errcode='23514';end if;
end;
$m123_clean$;

set local role m108_master_owner;
create function m108_master_private.m116_master_list_for_staff(
  p_session_digest text,p_resource text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m123_read$
declare
  v_auth jsonb;
  v_records jsonb;
  v_count bigint;
begin
  if p_session_digest is null
    or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_resource is null
    or p_resource not in ('teacher','subject') then return null;end if;

  -- Reuse the M-121 strict staff + BOTH global grant checks, including
  -- FOR SHARE locks on session/staff/grants and global epoch, within
  -- THIS SAME PostgREST RPC / PostgreSQL transaction. No service_role
  -- raw table read after preflight.
  v_auth:=m108_master_private.m121_master_bootstrap_for_staff(p_session_digest);
  if v_auth is null then return null;end if;

  -- Guard both canonical tables against undeclared legacy drift; never
  -- silently strip malformed/duplicate entries or return partial lists.
  if p_resource='teacher' then
    if exists(select 1 from public.teachers where
      code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60
      or name<>btrim(name) or length(name) not between 3 and 80)
    then raise exception 'M123_NONCANONICAL_TEACHER'
      using errcode='23514';end if;
    select count(*),coalesce(
      jsonb_agg(jsonb_build_object(
        'id',r.id,'code',r.code,'name',r.name,'isActive',r.is_active,
        'createdAt',r.created_at,'updatedAt',r.updated_at
      ) order by r.name,r.id),'[]'::jsonb)
    into v_count,v_records from (
      select id,code,name,is_active,created_at,updated_at
      from public.teachers order by name,id limit 5001
    ) r;
  else
    if exists(select 1 from public.subjects where
      code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60
      or name<>btrim(name) or length(name) not between 2 and 100)
    then raise exception 'M123_NONCANONICAL_SUBJECT'
      using errcode='23514';end if;
    select count(*),coalesce(
      jsonb_agg(jsonb_build_object(
        'id',r.id,'code',r.code,'name',r.name,'isActive',r.is_active,
        'createdAt',r.created_at,'updatedAt',r.updated_at
      ) order by r.name,r.id),'[]'::jsonb)
    into v_count,v_records from (
      select id,code,name,is_active,created_at,updated_at
      from public.subjects order by name,id limit 5001
    ) r;
  end if;
  if v_count>5000 then raise exception 'M123_MASTER_LIST_TOO_LARGE'
    using errcode='23514';end if;

  return jsonb_build_object('success',true,'resource',p_resource,
    'staffRole','academic_admin','actorId',v_auth->'actorId',
    'masterEpoch',v_auth->'masterEpoch','records',v_records);
end;
$m123_read$;
reset role;

-- Public, SECURITY INVOKER wrapper is the sole exposed PostgREST RPC.
create function public.m116_master_list_for_staff(
  p_session_digest text,p_resource text
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m123_wrapper$
  select m108_master_private.m116_master_list_for_staff(
    p_session_digest,p_resource);
$m123_wrapper$;
revoke all on function public.m116_master_list_for_staff(text,text)
  from public,anon,authenticated;
revoke all on function m108_master_private.m116_master_list_for_staff(text,text)
  from public,anon,authenticated;
grant execute on function m108_master_private.m116_master_list_for_staff(text,text)
  to service_role;
grant execute on function public.m116_master_list_for_staff(text,text)
  to service_role;

-- One PostgREST statement retains the same row locks while it sleeps:
-- only for testing M-082 epoch mutation races, with fixed finite duration.
create function public.m123_hold_master_list(
  p_session_digest text,p_resource text,p_hold_ms integer
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m123_hold$
declare v_data jsonb;
begin
  if p_hold_ms is null or p_hold_ms not between 100 and 1500
  then raise exception 'M123_INVALID_HOLD' using errcode='23514';end if;
  v_data:=public.m116_master_list_for_staff(p_session_digest,p_resource);
  if v_data is null then return null;end if;
  perform pg_catalog.pg_sleep(p_hold_ms/1000.0);
  return v_data;
end;
$m123_hold$;
revoke all on function public.m123_hold_master_list(text,text,integer)
  from public,anon,authenticated;
grant execute on function public.m123_hold_master_list(text,text,integer)
  to service_role;

do $m123_check$
begin
  if (select pg_get_userbyid(proowner) from pg_proc where
      oid='m108_master_private.m116_master_list_for_staff(text,text)'::regprocedure)
      is distinct from 'm108_master_owner'
    or (select prosecdef from pg_proc where
      oid='public.m116_master_list_for_staff(text,text)'::regprocedure)
    or has_function_privilege('anon',
      'public.m116_master_list_for_staff(text,text)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m116_master_list_for_staff(text,text)','EXECUTE')
    or has_function_privilege('anon',
      'public.m123_hold_master_list(text,text,integer)','EXECUTE')
    or has_table_privilege('service_role',
      'public.m047_staff_sessions','SELECT')
    or has_any_column_privilege('service_role',
      'public.m082_master_epoch','UPDATE')
  then raise exception 'M123_PRIVILEGE_BOUNDARY_BROKEN'
    using errcode='23514';end if;
end;
$m123_check$;
commit;
notify pgrst,'reload schema';
