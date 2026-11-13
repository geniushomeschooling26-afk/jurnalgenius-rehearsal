-- M-113 TEST-ONLY: source-backed row read inside the master write transaction.
-- NEVER DEPLOY to school Supabase, staging or production.
-- Runs AFTER M-112 finished its role-downgrade proof, Docker only.
begin;

do $m113_pre$
begin
  if (select pg_get_userbyid(p.proowner) from pg_proc p
      where p.oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure)
    is distinct from 'm108_master_owner'
  then raise exception 'M113_REQUIRES_NONBYPASSRLS_PRIVATE_OWNER'
    using errcode='23514';end if;
  if not exists(select 1 from pg_class where relname='m111_subject_name_ci_uq')
  then raise exception 'M113_REQUIRES_M111_CANONICAL_UNIQUENESS'
    using errcode='23514';end if;
  if not exists (
    select 1 from m042_audit_prototype.staff_identities
    where id='47000000-0000-4000-8000-000000000001'
      and role='academic_admin' and active
  ) then raise exception 'M113_REQUIRES_M112_RESTORED_ROLE'
    using errcode='23514';end if;
end;
$m113_pre$;

-- Fixed synthetic tokens only: each DB digest is server-domain-prefixed
-- SHA-256 of exactly the corresponding Node 32-byte base64url token.
insert into public.m047_staff_sessions(
  session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at
)
select v.session_digest,s.id,s.role,s.m047_auth_epoch,
  now(),now()+interval '1 hour'
from (values
 ('7d13815f57f907737de9f172898b34a2eecef87b1aa720a150a4f9bf358c2bf4',
  '47000000-0000-4000-8000-000000000001'::uuid),
 ('fb44acbe435e324907a109beb0c5b9b44adf64a058de7200cb3b131b3d2ece9c',
  '47000000-0000-4000-8000-000000000001'::uuid)
) as v(session_digest,staff_id)
join m042_audit_prototype.staff_identities s on s.id=v.staff_id
where s.active and s.role='academic_admin';

-- SECURITY INVOKER. Caller is service_role, which can SELECT master rows,
-- but cannot INSERT/UPDATE/DELETE them directly after M-107 revocation.
-- One PostgREST RPC call is one PostgreSQL transaction: the row is read
-- AFTER the private checked writer and BEFORE transaction COMMIT.
create function public.m113_master_write_with_row(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text,p_hold_ms integer
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m113$
declare
  v_result jsonb;
  v_row jsonb;
  v_id uuid;
begin
  v_result:=public.m108_guarded_master_write(
    p_session_digest,p_resource,p_operation,p_master_id,p_code,p_name,
    p_active,p_expected_epoch,p_request_id,p_hold_ms);
  if coalesce(v_result->>'success','false')<>'true'
  then return v_result;end if;
  v_id:=(v_result->>'masterId')::uuid;
  if v_result->>'resource'='teacher' then
    select jsonb_build_object(
      'id',t.id,'code',t.code,'name',t.name,'isActive',t.is_active,
      'createdAt',t.created_at,'updatedAt',t.updated_at)
    into v_row from public.teachers t where t.id=v_id;
  elsif v_result->>'resource'='subject' then
    select jsonb_build_object(
      'id',s.id,'code',s.code,'name',s.name,'isActive',s.is_active,
      'createdAt',s.created_at,'updatedAt',s.updated_at)
    into v_row from public.subjects s where s.id=v_id;
  else
    raise exception 'M113_UNEXPECTED_RESOURCE'
      using errcode='23514';
  end if;
  if v_row is null then
    raise exception 'M113_SOURCE_ROW_MISSING'
      using errcode='23514';
  end if;
  return v_result || jsonb_build_object('masterRecord',v_row);
end;
$m113$;
revoke all on function public.m113_master_write_with_row(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  from public,anon,authenticated;
grant execute on function public.m113_master_write_with_row(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  to service_role;

do $m113_check$
begin
  if (select p.prosecdef from pg_proc p
    where p.oid='public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure)
  then raise exception 'M113_WRAPPER_MUST_BE_INVOKER'
    using errcode='23514';end if;
  if exists(select 1 from pg_roles where rolname='m108_master_owner'
    and (rolsuper or rolbypassrls or rolcanlogin))
  then raise exception 'M113_OWNER_OVERPRIVILEGED'
    using errcode='23514';end if;
  if has_any_column_privilege('service_role','public.teachers','UPDATE')
    or has_any_column_privilege('service_role','public.subjects','UPDATE')
  then raise exception 'M113_DIRECT_DML_REOPENED'
    using errcode='23514';end if;
end;
$m113_check$;
commit;
notify pgrst,'reload schema';
