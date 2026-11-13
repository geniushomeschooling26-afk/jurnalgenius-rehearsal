-- M-109 DOCKER-ONLY: role-epoch revocation race for private M-108 master owner.
-- NEVER DEPLOY to school Supabase, staging or production. Synthetic records only.
-- Runs AFTER M-108 has revoked the original 999... session and subject grant.
begin;
do $preflight$
begin
  if not exists (
    select 1 from m042_audit_prototype.staff_identities
      where id='47000000-0000-4000-8000-000000000001'::uuid
        and role='academic_admin' and active
  ) then raise exception 'M109_REQUIRES_ACTIVE_SYNTHETIC_ADMIN'
    using errcode='23514';end if;
  if not exists (
    select 1 from public.m107_master_global_grants
      where staff_id='47000000-0000-4000-8000-000000000001'::uuid
        and resource='teacher' and grant_kind='manage'
  ) then raise exception 'M109_REQUIRES_TEACHER_GLOBAL_GRANT'
    using errcode='23514';end if;
  if not exists (
    select 1 from public.m047_staff_sessions
      where session_digest=repeat('9',64) and revoked_at is not null
  ) then raise exception 'M109_REQUIRES_M108_REVOKED_SESSION'
    using errcode='23514';end if;
  if exists (
    select 1 from public.m107_master_global_grants
      where staff_id='47000000-0000-4000-8000-000000000001'::uuid
        and resource='subject'
  ) then raise exception 'M109_REQUIRES_M108_SUBJECT_REVOKED'
    using errcode='23514';end if;
end;
$preflight$;

-- New valid and already expired test tokens use exactly the DB-held auth
-- epoch and staff identity. No browser can choose an arbitrary staff ID.
insert into public.m047_staff_sessions(
  session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at
)
select k.digest,s.id,'academic_admin',s.m047_auth_epoch,
  now()+k.age,now()+k.age+interval '1 hour'
from m042_audit_prototype.staff_identities s
cross join (values
  (repeat('8',64),interval '0 hours'),
  (repeat('6',64),interval '-3 hours')
) as k(digest,age)
where s.id='47000000-0000-4000-8000-000000000001'::uuid
  and s.active and s.role='academic_admin';

-- A narrowly selected role transition, never an arbitrary staff update.
-- The existing M-047 BEFORE UPDATE trigger increments auth_epoch.
create function public.m109_set_test_staff_role(p_role text)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m109$
declare v_role text;v_epoch bigint;
begin
  if p_role is null or p_role not in
    ('academic_admin','academic_auditor') then
    return jsonb_build_object('success',false,'code','INVALID_ROLE');end if;
  update m042_audit_prototype.staff_identities
    set role=p_role
    where id='47000000-0000-4000-8000-000000000001'::uuid
      and active and role<>p_role
    returning role,m047_auth_epoch into v_role,v_epoch;
  if v_role is null then
    return jsonb_build_object('success',false,'code','INVALID_ROLE_TRANSITION');end if;
  return jsonb_build_object('success',true,'role',v_role,'epoch',v_epoch);
end;
$m109$;
revoke all on function public.m109_set_test_staff_role(text)
  from public,anon,authenticated;
grant execute on function public.m109_set_test_staff_role(text)
  to service_role;

-- Synthetic issue ONLY for active admin after role is restored. The two
-- allowed digests are fixed test values, not caller-chosen credentials.
create function public.m109_issue_test_admin_session(p_kind text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m109$
declare v_digest text;v_issued boolean;
begin
  if p_kind='after_restore' then v_digest:=repeat('7',64);
  elsif p_kind='after_rollback' then v_digest:=repeat('5',64);
  else return false;end if;
  insert into public.m047_staff_sessions(
    session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at
  )
  select v_digest,s.id,s.role,s.m047_auth_epoch,now(),now()+interval '1 hour'
  from m042_audit_prototype.staff_identities s
  where s.id='47000000-0000-4000-8000-000000000001'::uuid
    and s.role='academic_admin' and s.active
  on conflict(session_digest) do nothing
  returning true into v_issued;
  return coalesce(v_issued,false);
end;
$m109$;
revoke all on function public.m109_issue_test_admin_session(text)
  from public,anon,authenticated;
grant execute on function public.m109_issue_test_admin_session(text)
  to service_role;

-- A fixed-subject observer is privileged because M-105 intentionally
-- revoked service_role SELECT on staff_identities. Test-only definer.
create function public.m109_staff_role_epoch()
returns jsonb language sql security definer
set search_path=pg_catalog,pg_temp as $m109$
  select jsonb_build_object('role',role,'epoch',m047_auth_epoch,'active',active)
  from m042_audit_prototype.staff_identities
  where id='47000000-0000-4000-8000-000000000001'::uuid;
$m109$;
revoke all on function public.m109_staff_role_epoch()
  from public,anon,authenticated;
grant execute on function public.m109_staff_role_epoch()
  to service_role;

-- PostgreSQL automatically acquires RowShareLock on FOR SHARE; a granted
-- holder must outlive the attempted concurrent staff role transition.
create function public.m109_staff_lock_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $m109$
  select exists (
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='m042_audit_prototype.staff_identities'::regclass
      and l.mode='RowShareLock' and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  );
$m109$;
revoke all on function public.m109_staff_lock_active()
  from public,anon,authenticated;
grant execute on function public.m109_staff_lock_active()
  to service_role;

do $m109_check$
begin
  if has_any_column_privilege('service_role',
    'public.m082_master_epoch','UPDATE')
  then raise exception 'M109_SERVICE_MASTER_EPOCH_UNGUARDED'
    using errcode='23514';end if;
  if has_table_privilege('service_role',
    'm042_audit_prototype.staff_identities','UPDATE')
  then raise exception 'M109_DIRECT_STAFF_ROLE_WRITE_REOPENED'
    using errcode='23514';end if;
  if to_regprocedure('public.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)') is not null
  then raise exception 'M109_PUBLIC_POSTGRES_MASTER_WRITER_RESTORED'
    using errcode='23514';end if;
  if (select rolsuper or rolbypassrls or rolcanlogin
    from pg_roles where rolname='m108_master_owner')
  then raise exception 'M109_PRIVATE_OWNER_PRIVILEGE_REGRESSION'
    using errcode='23514';end if;
end;
$m109_check$;
commit;
notify pgrst,'reload schema';
