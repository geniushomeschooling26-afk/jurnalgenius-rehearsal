-- M-129: Docker-only, per-staff authorized student list, bounded UUID keyset.
-- NEVER DEPLOY TO SCHOOL SUPABASE, HOSTED PREVIEW, STAGING OR PRODUCTION.
-- Requires M-128 GET+CAS and M-126 writer. BEFORE M-122 revocations.
begin;
do $m129_pre$
begin
  if to_regprocedure('public.m128_scoped_student_read(text,uuid,integer)') is null
     or to_regprocedure('public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)') is null
  then raise exception 'M129_REQUIRES_M128_M126' using errcode='23514';end if;
  if to_regprocedure('public.m122_test_hold_atomic_bootstrap(text,integer)') is not null
  then raise exception 'M129_MUST_RUN_BEFORE_M122' using errcode='23514';end if;
  if has_table_privilege('service_role','public.students','INSERT')
     or has_any_column_privilege('service_role','public.students','UPDATE')
     or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M129_DIRECT_STUDENT_DML_REOPENED' using errcode='23514';end if;
end;
$m129_pre$;

-- Reuse M-124's existing nonlogin/non-BYPASSRLS owner and existing RLS
-- SELECT/lock grants. Neither service_role nor browser gets raw student list.
set local role m124_student_owner;
create function m124_student_private.m129_scoped_student_list(
  p_session_digest text,p_cursor uuid,p_page_size integer,p_hold_ms integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m129_list$
declare
  v_actor uuid;
  v_epoch bigint;
  v_candidates uuid[];
  v_candidate_count integer;
  v_id uuid;
  v_scope text;
  v_grant text;
  v_revision bigint;
  v_student public.students%rowtype;
  v_rows jsonb:='[]'::jsonb;
  v_last uuid;
  v_has_more boolean;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
     or p_page_size is null or p_page_size not between 1 and 50
     or p_hold_ms is null or p_hold_ms not between 0 and 1500
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  -- No global list permission; exact active academic_admin session required.
  -- Lock session/staff identity to serialize role downgrade/revocation.
  select t.staff_id into v_actor
    from public.m047_staff_sessions t
    join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    where t.session_digest=p_session_digest
      and t.revoked_at is null and t.expires_at>clock_timestamp()
      and s.active and s.role='academic_admin'
      and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    for share of t,s;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M129_MASTER_EPOCH_MISSING' using errcode='23514';end if;

  -- Bounded candidate discovery under this privileged, session-verified
  -- transaction: only the actor's exact manage grants for current category.
  -- UUID is stable/unique; no offset, unrestricted scan/count or user sort.
  -- Discovery is not the authority: every candidate is locked/revalidated.
  select coalesce(array_agg(q.student_id order by q.student_id),array[]::uuid[])
    into v_candidates
    from (
      select g.student_id
      from public.m049_staff_student_scopes g
      join public.students s on s.id=g.student_id
      join public.m124_student_create_grants c
        on c.staff_id=g.staff_id and c.category=s.category
      where g.staff_id=v_actor and g.grant_kind='manage'
        and c.grant_kind='manage'
        and (p_cursor is null or g.student_id>p_cursor)
      order by g.student_id
      limit (p_page_size+1)
    ) q;
  v_candidate_count:=coalesce(array_length(v_candidates,1),0);
  v_has_more:=v_candidate_count>p_page_size;

  -- Per-record locks in the M-126/M-128 order:
  -- exact student scope -> gate -> source -> category manage grant.
  -- If any grant/source changed after discovery, deny the whole page.
  for v_id in select unnest(v_candidates) limit p_page_size loop
    select grant_kind into v_scope
      from public.m049_staff_student_scopes
      where staff_id=v_actor and student_id=v_id and grant_kind='manage'
      for share;
    if v_scope is null then
      return jsonb_build_object('success',false,'code','STAFF_SCOPE_CHANGED');end if;
    select revision into v_revision from public.m059_student_write_gates
      where student_id=v_id for share;
    if not found then
      return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
    select * into v_student from public.students
      where id=v_id for share;
    if not found then
      return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');end if;
    select grant_kind into v_grant
      from public.m124_student_create_grants
      where staff_id=v_actor and category=v_student.category
        and grant_kind='manage' for share;
    if v_grant is null then
      return jsonb_build_object('success',false,'code','STAFF_SCOPE_CHANGED');end if;

    v_rows:=v_rows||jsonb_build_array(jsonb_build_object(
      'id',v_student.id,'code',v_student.code,'name',v_student.name,
      'level',v_student.level,'category',v_student.category,
      'isActive',v_student.is_active,'expectedRevision',v_revision));
    v_last:=v_id;
  end loop;

  -- Test-only hold proves actual row locks; hosted path always sends zero.
  if p_hold_ms>0 then perform pg_catalog.pg_sleep(p_hold_ms/1000.0);end if;

  return jsonb_build_object('success',true,'actorId',v_actor,
    'masterEpoch',v_epoch,'records',v_rows,'hasMore',v_has_more,
    'nextCursor',case when v_has_more then v_last else null end);
end;
$m129_list$;
reset role;

-- Expose ONLY one SECURITY INVOKER service-role RPC.
create function public.m129_scoped_student_list(
  p_session_digest text,p_cursor uuid,p_page_size integer,p_hold_ms integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m129_wrapper$
  select m124_student_private.m129_scoped_student_list(
    p_session_digest,p_cursor,p_page_size,p_hold_ms);
$m129_wrapper$;
revoke all on function public.m129_scoped_student_list(text,uuid,integer,integer)
  from public,anon,authenticated;
revoke all on function m124_student_private.m129_scoped_student_list(text,uuid,integer,integer)
  from public,anon,authenticated;
grant execute on function public.m129_scoped_student_list(text,uuid,integer,integer)
  to service_role;
grant execute on function m124_student_private.m129_scoped_student_list(text,uuid,integer,integer)
  to service_role;

-- Disposable-only negative-test control. The M-105 security baseline
-- intentionally REVOKED direct SELECT/UPDATE scope-table privileges from
-- service_role. Never weaken that boundary to arrange a test fixture.
-- A postgres-owned SECURITY DEFINER can toggle ONLY the fixed synthetic
-- staff/admin B object, between the exact existing CHECK-constrained grants.
-- This helper must NEVER be copied into any hosted migration or live route.
create function public.m129_test_set_b_scope(p_grant_kind text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m129_test_scope$
declare
  v_rows bigint;
begin
  if p_grant_kind is null or p_grant_kind not in ('manage','read')
  then return false;end if;
  update public.m049_staff_student_scopes
    set grant_kind=p_grant_kind
    where staff_id='47000000-0000-4000-8000-000000000001'::uuid
      and student_id='20000000-0000-4000-8000-000000000072'::uuid;
  get diagnostics v_rows=row_count;
  return v_rows=1;
end;
$m129_test_scope$;
revoke all on function public.m129_test_set_b_scope(text)
  from public,anon,authenticated;
grant execute on function public.m129_test_set_b_scope(text)
  to service_role;

do $m129_check$
begin
  if (select pg_get_userbyid(proowner) from pg_proc where
    oid='m124_student_private.m129_scoped_student_list(text,uuid,integer,integer)'::regprocedure)
       is distinct from 'm124_student_owner'
    or exists(select 1 from pg_roles where rolname='m124_student_owner'
      and (rolsuper or rolbypassrls or rolcanlogin))
    or (select prosecdef from pg_proc where
      oid='public.m129_scoped_student_list(text,uuid,integer,integer)'::regprocedure)
    or has_function_privilege('anon',
      'public.m129_scoped_student_list(text,uuid,integer,integer)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m129_scoped_student_list(text,uuid,integer,integer)','EXECUTE')
    or has_table_privilege('service_role','public.m124_student_create_grants','SELECT')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
    or has_table_privilege('m124_student_owner','public.student_report_draft_archives','INSERT')
  then raise exception 'M129_LEAST_PRIVILEGE_BROKEN' using errcode='23514';end if;
end;
$m129_check$;
commit;
notify pgrst,'reload schema';
