-- M-108 DOCKER-ONLY privilege-limited master writer after M-107 HTTP.
-- NEVER install in Supabase school, staging or Production. Synthetic fixture only.
-- Moves the proven M-107 writer out of public and replaces its postgres owner
-- with a NOLOGIN NOSUPERUSER NOBYPASSRLS function owner.
begin;
create role m108_master_owner
  nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m108_master_private authorization m108_master_owner;
revoke all on schema m108_master_private from public,anon,authenticated;
grant usage on schema m108_master_private to service_role;
grant usage on schema m042_audit_prototype to m108_master_owner;
grant usage on schema public to m108_master_owner;

-- Minimal effective source permissions; no DELETE or archive access.
grant select on public.teachers,public.subjects,public.m082_master_epoch,
  public.m047_staff_sessions,public.m107_master_global_grants,
  public.journals,public.journal_students,public.counselor_reports
  to m108_master_owner;
grant select on m042_audit_prototype.staff_identities to m108_master_owner;
grant insert(code,name,is_active) on public.teachers to m108_master_owner;
grant insert(code,name,is_active) on public.subjects to m108_master_owner;
grant update(code,name,is_active,updated_at) on public.teachers
  to m108_master_owner;
grant update(code,name,is_active,updated_at) on public.subjects
  to m108_master_owner;
grant update(revision) on public.m082_master_epoch to m108_master_owner;
grant insert(request_id,actor_id,resource,operation,master_id,
  affected_students,affected_months,epoch_after)
  on public.m107_master_write_audits to m108_master_owner;

-- PostgreSQL row locking SELECT ... FOR SHARE additionally requires UPDATE
-- privilege on at least one column. Supply a single column but make actual
-- changes fail via RLS WITH CHECK(false) on these identity/grant tables.
grant update(revoked_at) on public.m047_staff_sessions to m108_master_owner;
grant update(active) on m042_audit_prototype.staff_identities
  to m108_master_owner;
grant update(grant_kind) on public.m107_master_global_grants
  to m108_master_owner;

-- Explicitly scoped to the fixture's private nonlogin role. No policies for
-- service_role, anon, authenticated or arbitrary role inheritance are added.
create policy m108_teacher_select on public.teachers
  for select to m108_master_owner using(true);
create policy m108_teacher_insert on public.teachers
  for insert to m108_master_owner with check(true);
create policy m108_teacher_update on public.teachers
  for update to m108_master_owner using(true) with check(true);
create policy m108_subject_select on public.subjects
  for select to m108_master_owner using(true);
create policy m108_subject_insert on public.subjects
  for insert to m108_master_owner with check(true);
create policy m108_subject_update on public.subjects
  for update to m108_master_owner using(true) with check(true);
create policy m108_epoch_select on public.m082_master_epoch
  for select to m108_master_owner using(true);
create policy m108_epoch_update on public.m082_master_epoch
  for update to m108_master_owner using(true) with check(true);
create policy m108_session_select on public.m047_staff_sessions
  for select to m108_master_owner using(true);
create policy m108_session_lock_only on public.m047_staff_sessions
  for update to m108_master_owner using(true) with check(false);
create policy m108_staff_select on m042_audit_prototype.staff_identities
  for select to m108_master_owner using(true);
create policy m108_staff_lock_only on m042_audit_prototype.staff_identities
  for update to m108_master_owner using(true) with check(false);
create policy m108_grant_select on public.m107_master_global_grants
  for select to m108_master_owner using(true);
create policy m108_grant_lock_only on public.m107_master_global_grants
  for update to m108_master_owner using(true) with check(false);
create policy m108_journals_select on public.journals
  for select to m108_master_owner using(true);
create policy m108_members_select on public.journal_students
  for select to m108_master_owner using(true);
create policy m108_counselor_select on public.counselor_reports
  for select to m108_master_owner using(true);
create policy m108_audit_insert on public.m107_master_write_audits
  for insert to m108_master_owner with check(true);

-- Preserve the M-107 behavior; change only function schema and effective
-- owner. Public POST /rpc/m107_guarded_master_write is now GONE.
alter function public.m107_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  set schema m108_master_private;
alter function m108_master_private.m107_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  owner to m108_master_owner;
revoke all on function m108_master_private.m107_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  from public,anon,authenticated,service_role;
grant execute on function m108_master_private.m107_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  to service_role;

-- Public bridge has SECURITY INVOKER, no privileged postgres definer.
create function public.m108_guarded_master_write(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text,p_hold_ms integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m108$
  select m108_master_private.m107_guarded_master_write(
    p_session_digest,p_resource,p_operation,p_master_id,p_code,p_name,
    p_active,p_expected_epoch,p_request_id,p_hold_ms);
$m108$;
revoke all on function public.m108_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  from public,anon,authenticated;
grant execute on function public.m108_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  to service_role;

-- Proof of owner and grant boundaries through catalog, not client claim.
create function public.m108_owner_proof()
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m108$
  select jsonb_build_object(
    'owner',(select pg_get_userbyid(p.proowner) from pg_proc p
      where p.oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure),
    'isDefiner',(select p.prosecdef from pg_proc p
      where p.oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure),
    'isSuperuser',(select rolsuper from pg_roles where rolname='m108_master_owner'),
    'bypassesRls',(select rolbypassrls from pg_roles where rolname='m108_master_owner'),
    'canLogin',(select rolcanlogin from pg_roles where rolname='m108_master_owner'),
    'canReadStudents',has_table_privilege('m108_master_owner',
      'public.students','SELECT'),
    'canInsertArchive',has_table_privilege('m108_master_owner',
      'public.student_report_draft_archives','INSERT'),
    'canDeleteTeacher',has_table_privilege('m108_master_owner',
      'public.teachers','DELETE'),
    'serviceCanUpdateEpoch',has_any_column_privilege('service_role',
      'public.m082_master_epoch','UPDATE'),
    'privateExposedToAnon',has_schema_privilege('anon',
      'm108_master_private','USAGE'),
    'publicBridgeIsDefiner',(select p.prosecdef from pg_proc p
      where p.oid='public.m108_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure));
$m108$;
revoke all on function public.m108_owner_proof()
  from public,anon,authenticated;
grant execute on function public.m108_owner_proof() to service_role;

-- Test-only privileged controls are limited to known synthetic records.
-- NOT A PRODUCTION STAFF PROVISIONING OR REVOCATION ENDPOINT.
create function public.m108_test_revoke_control(p_kind text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m108$
declare v_changed boolean;
begin
  if p_kind='subject_grant' then
    delete from public.m107_master_global_grants
      where staff_id='47000000-0000-4000-8000-000000000001'
        and resource='subject'
      returning true into v_changed;
  elsif p_kind='session' then
    update public.m047_staff_sessions set revoked_at=clock_timestamp()
      where session_digest=repeat('9',64) and revoked_at is null
      returning true into v_changed;
  else
    return false;
  end if;
  return coalesce(v_changed,false);
end;
$m108$;
revoke all on function public.m108_test_revoke_control(text)
  from public,anon,authenticated;
grant execute on function public.m108_test_revoke_control(text)
  to service_role;

create function public.m108_master_grant_lock_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $m108$
  select exists (
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='public.m107_master_global_grants'::regclass
      and l.mode='RowShareLock' and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  );
$m108$;
revoke all on function public.m108_master_grant_lock_active()
  from public,anon,authenticated;
grant execute on function public.m108_master_grant_lock_active()
  to service_role;

do $m108_check$
begin
  if to_regprocedure('public.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)') is not null
  then raise exception 'M108_PUBLIC_POSTGRES_DEFINER_REMAINS' using errcode='23514';end if;
  if (select rolsuper or rolbypassrls or rolcanlogin from pg_roles
      where rolname='m108_master_owner')
  then raise exception 'M108_OWNER_NOT_RESTRICTED' using errcode='23514';end if;
  if has_table_privilege('m108_master_owner','public.students','SELECT')
    or has_table_privilege('m108_master_owner',
      'public.student_report_draft_archives','INSERT')
    or has_table_privilege('m108_master_owner','public.teachers','DELETE')
  then raise exception 'M108_OWNER_OVERPRIVILEGED' using errcode='23514';end if;
  if has_any_column_privilege('service_role','public.m082_master_epoch','UPDATE')
  then raise exception 'M108_SERVICE_EPOCH_WRITE_RESTORED' using errcode='23514';end if;
end;
$m108_check$;
commit;
notify pgrst,'reload schema';
