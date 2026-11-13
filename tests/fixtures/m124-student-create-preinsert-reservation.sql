-- M-124 CI-ONLY student CREATE/pre-insert identity reservation pilot.
-- NEVER DEPLOY to school Supabase, hosted staging or Production. No active API.
-- Install after M-097 direct student DML cutover and M-123 HTTP proof,
-- before M-122 revokes fixed M-113 synthetic sessions and subject grant.
begin;
do $pre$
begin
  if has_table_privilege('service_role','public.students','INSERT')
     or has_any_column_privilege('service_role','public.students','UPDATE')
     or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M124_REQUIRES_M097_DIRECT_DML_CLOSED'
    using errcode='23514';end if;
  if to_regprocedure('public.m116_master_list_for_staff(text,text)') is null
    or to_regprocedure('public.m121_master_bootstrap_for_staff(text)') is null
  then raise exception 'M124_REQUIRES_M123_AND_M121' using errcode='23514';end if;
  if to_regprocedure('public.m122_test_hold_atomic_bootstrap(text,integer)') is not null
  then raise exception 'M124_MUST_RUN_BEFORE_M122_REVOCATION'
    using errcode='23514';end if;
  if not exists(select 1 from public.m047_staff_sessions t
      join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    where t.session_digest='7d13815f57f907737de9f172898b34a2eecef87b1aa720a150a4f9bf358c2bf4'
      and t.revoked_at is null and t.expires_at>clock_timestamp()
      and s.active and s.role='academic_admin'
      and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch)
  then raise exception 'M124_REQUIRES_M113_FRESH_SESSION'
    using errcode='23514';end if;
  if exists(select 1 from public.students
    group by category,lower(code) having count(*)>1)
  then raise exception 'M124_EXISTING_STUDENT_CODE_COLLISIONS'
    using errcode='23514';end if;
end;
$pre$;

-- Preserve student identity uniqueness even if another writer omits
-- cooperative advisory locking. Must preflight actual legacy collisions.
create unique index m124_students_category_code_ci_uq
  on public.students(category,lower(code));

create role m124_student_owner
  nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m124_student_private authorization m124_student_owner;
revoke all on schema m124_student_private from public,anon,authenticated;
grant usage on schema m124_student_private to service_role;
grant usage on schema m042_audit_prototype,public to m124_student_owner;

-- Separate global create permission: an absent student cannot have a
-- per-student scoped grant. The actual school grant model is NOT approved.
create table public.m124_student_create_grants(
  staff_id uuid not null references m042_audit_prototype.staff_identities(id),
  category text not null check(category in ('SD','SMP','SMA','Independent')),
  grant_kind text not null check(grant_kind='manage'),
  primary key(staff_id,category)
);
alter table public.m124_student_create_grants enable row level security;
revoke all on public.m124_student_create_grants
  from public,anon,authenticated,service_role;
insert into public.m124_student_create_grants(staff_id,category,grant_kind)
values ('47000000-0000-4000-8000-000000000001','SD','manage'),
       ('47000000-0000-4000-8000-000000000001','Independent','manage');

create table public.m124_student_create_audits(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null unique references public.students(id),
  code text not null,
  category text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m124_student_create_audits enable row level security;
revoke all on public.m124_student_create_audits
  from public,anon,authenticated,service_role;
grant select on public.m124_student_create_audits to service_role;

-- Narrow owner can read/lock auth and global create grant but cannot
-- revoke or mutate these records. FOR SHARE needs column UPDATE privilege,
-- guarded by role-specific RLS WITH CHECK(false) just as M-108.
grant select on public.m047_staff_sessions,
  m042_audit_prototype.staff_identities,public.m124_student_create_grants,
  public.m082_master_epoch,public.students,
  public.m059_student_write_gates to m124_student_owner;
grant update(revoked_at) on public.m047_staff_sessions to m124_student_owner;
grant update(active) on m042_audit_prototype.staff_identities to m124_student_owner;
grant update(grant_kind) on public.m124_student_create_grants to m124_student_owner;
grant update(revision) on public.m082_master_epoch to m124_student_owner;
grant insert(code,name,level,category,display_all,is_active)
  on public.students to m124_student_owner;
grant insert(student_id) on public.m059_student_write_gates to m124_student_owner;
grant insert(request_id,actor_id,student_id,code,category)
  on public.m124_student_create_audits to m124_student_owner;

create policy m124_session_read on public.m047_staff_sessions
  for select to m124_student_owner using(true);
create policy m124_session_lock_only on public.m047_staff_sessions
  for update to m124_student_owner using(true) with check(false);
create policy m124_staff_read on m042_audit_prototype.staff_identities
  for select to m124_student_owner using(true);
create policy m124_staff_lock_only on m042_audit_prototype.staff_identities
  for update to m124_student_owner using(true) with check(false);
create policy m124_grant_read on public.m124_student_create_grants
  for select to m124_student_owner using(true);
create policy m124_grant_lock_only on public.m124_student_create_grants
  for update to m124_student_owner using(true) with check(false);
create policy m124_epoch_read on public.m082_master_epoch
  for select to m124_student_owner using(true);
create policy m124_epoch_lock_only on public.m082_master_epoch
  for update to m124_student_owner using(true) with check(false);
create policy m124_student_read on public.students
  for select to m124_student_owner using(true);
create policy m124_student_create on public.students
  for insert to m124_student_owner with check(true);
create policy m124_gate_read on public.m059_student_write_gates
  for select to m124_student_owner using(true);
create policy m124_gate_create on public.m059_student_write_gates
  for insert to m124_student_owner with check(true);
create policy m124_audit_append on public.m124_student_create_audits
  for insert to m124_student_owner with check(true);

set local role m124_student_owner;
create function m124_student_private.m124_guarded_student_create(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text,
  p_hold_ms integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m124_create$
declare
  v_actor uuid;
  v_epoch bigint;
  v_student uuid;
  v_gate bigint;
  v_key bigint;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_code is null or char_length(p_code) not between 1 and 40
    or p_code !~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'
    or p_name is null or char_length(p_name) not between 2 and 100
    or p_name<>btrim(p_name) or p_name ~ '[[:cntrl:]]'
    or p_level is null or p_level not in ('SD','SMP','SMA')
    or p_category is null or p_category not in ('SD','SMP','SMA','Independent')
    or (p_category<>'Independent' and p_level<>p_category)
    or p_display_all is null
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_hold_ms is null or p_hold_ms not between 0 and 1500
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  -- The identity cannot be scoped to a student_id that does not exist.
  -- Lock actual revocable staff session, role/epoch and category grant.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m124_student_create_grants g
    on g.staff_id=t.staff_id and g.category=p_category
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_CREATE_DENIED');
  end if;
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M124_MASTER_EPOCH_MISSING' using errcode='23514';
  end if;

  -- Transaction-scoped key exists before the student row. Identical
  -- (category, canonical code) pairs serialize even on absent rows.
  -- Hash collisions only over-serialize; UNIQUE index remains DB backstop.
  v_key:=pg_catalog.hashtextextended(p_category||chr(31)||p_code,0);
  perform pg_catalog.pg_advisory_xact_lock(v_key);
  if p_hold_ms>0 then
    perform pg_catalog.pg_sleep(p_hold_ms/1000.0);
  end if;
  if exists(select 1 from public.students
     where category=p_category and lower(code)=lower(p_code)) then
    return jsonb_build_object('success',false,'code','STUDENT_DUPLICATE');
  end if;

  insert into public.students(code,name,level,category,display_all,is_active)
    values(p_code,p_name,p_level,p_category,p_display_all,true)
    returning id into strict v_student;
  -- Initializes the M-059 per-student gate before commit, so later
  -- cooperating writers can lock this new student immediately.
  insert into public.m059_student_write_gates(student_id)
    values(v_student) returning revision into strict v_gate;
  insert into public.m124_student_create_audits(
    request_id,actor_id,student_id,code,category)
  values(p_request_id,v_actor,v_student,p_code,p_category);

  return jsonb_build_object('success',true,'studentId',v_student,
    'actorId',v_actor,'code',p_code,'category',p_category,
    'gateRevision',v_gate,'masterEpoch',v_epoch);
end;
$m124_create$;
reset role;

create function public.m124_guarded_student_create(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text,
  p_hold_ms integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m124_wrapper$
  select m124_student_private.m124_guarded_student_create(
    p_session_digest,p_code,p_name,p_level,p_category,p_display_all,
    p_request_id,p_hold_ms);
$m124_wrapper$;
revoke all on function public.m124_guarded_student_create(
  text,text,text,text,text,boolean,text,integer)
  from public,anon,authenticated;
revoke all on function m124_student_private.m124_guarded_student_create(
  text,text,text,text,text,boolean,text,integer)
  from public,anon,authenticated;
grant execute on function public.m124_guarded_student_create(
  text,text,text,text,text,boolean,text,integer) to service_role;
grant execute on function m124_student_private.m124_guarded_student_create(
  text,text,text,text,text,boolean,text,integer) to service_role;

-- Test-only advisory lock observation for a started, held pre-insert RPC.
create function public.m124_preinsert_lock_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $m124_probe$
  select exists(select 1 from pg_catalog.pg_locks l
    where l.locktype='advisory' and l.mode='ExclusiveLock'
      and l.granted and l.pid<>pg_catalog.pg_backend_pid());
$m124_probe$;
revoke all on function public.m124_preinsert_lock_active()
  from public,anon,authenticated;
grant execute on function public.m124_preinsert_lock_active() to service_role;

do $check$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
    where oid='m124_student_private.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)'::regprocedure)
    is distinct from 'm124_student_owner'
    or exists(select 1 from pg_roles where rolname='m124_student_owner'
      and (rolsuper or rolbypassrls or rolcanlogin))
    or (select prosecdef from pg_proc
      where oid='public.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)'::regprocedure)
    or has_function_privilege('anon',
       'public.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)','EXECUTE')
    or has_function_privilege('authenticated',
       'public.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)','EXECUTE')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
    or has_table_privilege('service_role','public.m124_student_create_grants','SELECT')
    or has_any_column_privilege('m124_student_owner','public.students','UPDATE')
    or has_table_privilege('m124_student_owner','public.students','DELETE')
    or has_table_privilege('m124_student_owner','public.student_report_draft_archives','INSERT')
  then raise exception 'M124_LEAST_PRIVILEGE_BOUNDARY_BROKEN' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
