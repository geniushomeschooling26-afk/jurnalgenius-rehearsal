-- M-126: full student UPDATE and STATUS guarded writer in disposable Docker.
-- NEVER DEPLOY TO SCHOOL SUPABASE, STAGING OR PRODUCTION.
-- Requires M-124, M-125; runs BEFORE M-122 synthetic revocations.
begin;
do $pre$
begin
  if to_regprocedure('public.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)') is null
    or to_regprocedure('public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)') is null
    or to_regclass('public.m124_students_category_code_ci_uq') is null
  then raise exception 'M126_REQUIRES_M124_M125' using errcode='23514';end if;
  if has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M126_DIRECT_STUDENT_DML_NOT_DENIED' using errcode='23514';end if;
  if to_regprocedure('public.m122_test_hold_atomic_bootstrap(text,integer)') is not null
  then raise exception 'M126_RUN_BEFORE_M122' using errcode='23514';end if;
end;
$pre$;

-- Existing synthetic students A and B need initialized coordination gates.
-- Scoped testing only: admin manages A (M-049), and grant B for an independent
-- concurrent control AFTER earlier negative-control Docker tests are finished.
insert into public.m059_student_write_gates(student_id)
select s.id from public.students s
where s.id in ('20000000-0000-4000-8000-000000000071'::uuid,
               '20000000-0000-4000-8000-000000000072'::uuid)
on conflict (student_id) do nothing;
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind)
values('47000000-0000-4000-8000-000000000001',
       '20000000-0000-4000-8000-000000000072','manage')
on conflict (staff_id,student_id) do update set grant_kind=excluded.grant_kind;

-- The same narrow nonlogin, non-BYPASSRLS owner as M-124 writes student data
-- and its per-student gate. Never widen service_role direct DML.
grant select on public.m049_staff_student_scopes to m124_student_owner;
grant update(grant_kind) on public.m049_staff_student_scopes to m124_student_owner;
grant update(code,name,level,category,display_all,is_active,updated_at)
  on public.students to m124_student_owner;
grant update(revision,updated_at) on public.m059_student_write_gates
  to m124_student_owner;
create policy m126_scope_read on public.m049_staff_student_scopes
  for select to m124_student_owner using(true);
create policy m126_scope_lock_only on public.m049_staff_student_scopes
  for update to m124_student_owner using(true) with check(false);
create policy m126_student_update on public.students
  for update to m124_student_owner using(true) with check(true);
create policy m126_gate_update on public.m059_student_write_gates
  for update to m124_student_owner using(true) with check(true);

create table public.m126_student_mutation_audits(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null references public.students(id),
  action text not null check(action in ('update','status')),
  before_state jsonb not null,
  after_state jsonb not null,
  gate_revision bigint not null check(gate_revision>=1),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m126_student_mutation_audits enable row level security;
revoke all on public.m126_student_mutation_audits
  from public,anon,authenticated,service_role;
grant select on public.m126_student_mutation_audits to service_role;
grant insert(request_id,actor_id,student_id,action,before_state,after_state,gate_revision)
  on public.m126_student_mutation_audits to m124_student_owner;
create policy m126_audit_insert on public.m126_student_mutation_audits
  for insert to m124_student_owner with check(true);

set local role m124_student_owner;
create function m124_student_private.m126_guarded_student_mutate(
  p_session_digest text,p_student_id uuid,p_action text,
  p_code text,p_name text,p_level text,p_category text,
  p_display_all boolean,p_is_active boolean,p_expected_revision bigint,
  p_request_id text,p_hold_ms integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m126_mutate$
declare
  v_actor uuid;
  v_epoch bigint;
  v_before public.students%rowtype;
  v_after public.students%rowtype;
  v_revision bigint;
  v_old_key bigint;
  v_new_key bigint;
  v_old_snapshot jsonb;
  v_new_snapshot jsonb;
  v_old_grant text;
  v_new_grant text;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_action is null or p_action not in ('update','status')
    or p_expected_revision is null or p_expected_revision<0
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_hold_ms is null or p_hold_ms not between 0 and 1500
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  if p_action='update' then
    if p_code is null or char_length(p_code) not between 1 and 40
      or p_code !~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'
      or p_name is null or char_length(p_name) not between 2 and 100
      or p_name<>btrim(p_name) or p_name ~ '[[:cntrl:]]'
      or p_level is null or p_level not in ('SD','SMP','SMA')
      or p_category is null or p_category not in ('SD','SMP','SMA','Independent')
      or (p_category<>'Independent' and p_level<>p_category)
      or p_display_all is null or p_is_active is not null
    then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  else
    if p_is_active is null or p_code is not null or p_name is not null
      or p_level is not null or p_category is not null
      or p_display_all is not null
    then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  end if;

  -- Locks establish revocable identity and exact student authorization
  -- before inspecting/modifying the mutable data. Never trust browser actor.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g
    on g.staff_id=t.staff_id and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;
  -- Required order: global epoch -> student gate -> exact source row.
  select revision into v_epoch
    from public.m082_master_epoch where id=1 for share;
  if v_epoch is null then
    raise exception 'M126_MASTER_EPOCH_MISSING' using errcode='23514';end if;
  select revision into v_revision
    from public.m059_student_write_gates where student_id=p_student_id for update;
  if not found then return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
  select * into v_before
    from public.students where id=p_student_id for update;
  if not found then return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');end if;

  -- Both the current and destination category must be authorized. Revocation
  -- waits until transaction finishes, including for cross-category UPDATE.
  select grant_kind into v_old_grant
    from public.m124_student_create_grants
    where staff_id=v_actor and category=v_before.category
      and grant_kind='manage' for share;
  if v_old_grant is null then
    return jsonb_build_object('success',false,'code','STAFF_CATEGORY_DENIED');end if;
  if p_action='update' and p_category is distinct from v_before.category then
    select grant_kind into v_new_grant
      from public.m124_student_create_grants
      where staff_id=v_actor and category=p_category
        and grant_kind='manage' for share;
    if v_new_grant is null then
      return jsonb_build_object('success',false,'code','STAFF_CATEGORY_DENIED');end if;
  end if;
  if v_revision<>p_expected_revision then
    return jsonb_build_object('success',false,'code','STALE_REVISION');end if;
  if p_action='status' and v_before.is_active=p_is_active then
    return jsonb_build_object('success',false,'code','NO_CHANGE');end if;
  if p_action='update'
    and v_before.code=p_code and v_before.name=p_name
    and v_before.level=p_level and v_before.category=p_category
    and v_before.display_all=p_display_all
  then return jsonb_build_object('success',false,'code','NO_CHANGE');end if;

  if p_action='update' then
    -- Reserve both identities deterministically to avoid advisory-lock
    -- inversions during cross-category moves and concurrent code swaps.
    v_old_key:=pg_catalog.hashtextextended(
      v_before.category||chr(31)||upper(v_before.code),0);
    v_new_key:=pg_catalog.hashtextextended(
      p_category||chr(31)||p_code,0);
    perform pg_catalog.pg_advisory_xact_lock(least(v_old_key,v_new_key));
    if v_new_key<>v_old_key then
      perform pg_catalog.pg_advisory_xact_lock(greatest(v_old_key,v_new_key));
    end if;
  end if;
  if p_hold_ms>0 then perform pg_catalog.pg_sleep(p_hold_ms/1000.0);end if;
  if p_action='update' then
    if exists(select 1 from public.students
      where id<>p_student_id and category=p_category
        and lower(code)=lower(p_code))
    then return jsonb_build_object('success',false,'code','STUDENT_DUPLICATE');end if;
    update public.students set
      code=p_code,name=p_name,level=p_level,category=p_category,
      display_all=p_display_all,updated_at=clock_timestamp()
      where id=p_student_id returning * into strict v_after;
  else
    update public.students set
      is_active=p_is_active,updated_at=clock_timestamp()
      where id=p_student_id returning * into strict v_after;
  end if;

  update public.m059_student_write_gates set
    revision=revision+1,updated_at=clock_timestamp()
    where student_id=p_student_id returning revision into strict v_revision;
  v_old_snapshot:=jsonb_build_object(
    'code',v_before.code,'name',v_before.name,'level',v_before.level,
    'category',v_before.category,'displayAll',v_before.display_all,
    'isActive',v_before.is_active);
  v_new_snapshot:=jsonb_build_object(
    'code',v_after.code,'name',v_after.name,'level',v_after.level,
    'category',v_after.category,'displayAll',v_after.display_all,
    'isActive',v_after.is_active);
  insert into public.m126_student_mutation_audits(
    request_id,actor_id,student_id,action,before_state,after_state,gate_revision)
  values(p_request_id,v_actor,p_student_id,p_action,v_old_snapshot,v_new_snapshot,v_revision);

  return jsonb_build_object('success',true,'studentId',p_student_id,
    'actorId',v_actor,'action',p_action,'gateRevision',v_revision,
    'masterEpoch',v_epoch,
    'studentRecord',jsonb_build_object(
      'id',v_after.id,'code',v_after.code,'name',v_after.name,
      'level',v_after.level,'category',v_after.category,
      'displayAll',v_after.display_all,'isActive',v_after.is_active,
      'createdAt',v_after.created_at,'updatedAt',v_after.updated_at));
end;
$m126_mutate$;
reset role;

-- PostgREST service-role-only entrypoint, never public mutation privilege.
create function public.m126_guarded_student_mutate(
  p_session_digest text,p_student_id uuid,p_action text,
  p_code text,p_name text,p_level text,p_category text,
  p_display_all boolean,p_is_active boolean,p_expected_revision bigint,
  p_request_id text,p_hold_ms integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m126_wrapper$
  select m124_student_private.m126_guarded_student_mutate(
    p_session_digest,p_student_id,p_action,p_code,p_name,p_level,p_category,
    p_display_all,p_is_active,p_expected_revision,p_request_id,p_hold_ms);
$m126_wrapper$;
revoke all on function public.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)
  from public,anon,authenticated;
revoke all on function m124_student_private.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)
  from public,anon,authenticated;
grant execute on function public.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)
  to service_role;
grant execute on function m124_student_private.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)
  to service_role;
do $post$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
    where oid='m124_student_private.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)'::regprocedure)
       is distinct from 'm124_student_owner'
    or (select prosecdef from pg_proc where
       oid='public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)'::regprocedure)
    or has_function_privilege('anon',
       'public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)','EXECUTE')
    or has_function_privilege('authenticated',
       'public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)','EXECUTE')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
    or has_table_privilege('m124_student_owner','public.students','DELETE')
    or has_table_privilege('m124_student_owner','public.student_report_draft_archives','INSERT')
    or has_table_privilege('m124_student_owner','public.m126_student_mutation_audits','UPDATE')
  then raise exception 'M126_LEAST_PRIVILEGE_BROKEN' using errcode='23514';end if;
end;
$post$;
commit;
notify pgrst,'reload schema';
