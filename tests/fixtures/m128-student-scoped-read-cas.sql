-- M-128: CI-ONLY authenticated staff student GET + CAS revision snapshot.
-- NEVER DEPLOY TO SCHOOL SUPABASE, HOSTED PREVIEW, STAGING OR PRODUCTION.
-- Run AFTER M-127, BEFORE M-122 synthetic staff/grant revocation tests.
begin;
do $m128_pre$
begin
  if to_regprocedure('public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)') is null
    or to_regprocedure('public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)') is null
    or to_regclass('public.m059_student_write_gates') is null
  then raise exception 'M128_REQUIRES_M126_M125_M059'
    using errcode='23514';end if;
  if to_regprocedure('public.m122_test_hold_atomic_bootstrap(text,integer)') is not null
  then raise exception 'M128_MUST_RUN_BEFORE_M122'
    using errcode='23514';end if;
  if has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M128_LEGACY_DIRECT_STUDENT_DML_REOPENED'
    using errcode='23514';end if;
end;
$m128_pre$;

-- Reuse the restricted M-124/M-126 owner. Do not grant new direct table
-- privileges to service_role, anon or authenticated. Existing RLS policies
-- provide narrow SELECT and FOR SHARE lock rights to this nonlogin owner.
set local role m124_student_owner;
create function m124_student_private.m128_scoped_student_read(
  p_session_digest text,p_student_id uuid,p_hold_ms integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m128_read$
declare
  v_actor uuid;
  v_epoch bigint;
  v_revision bigint;
  v_student public.students%rowtype;
  v_grant text;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_hold_ms is null or p_hold_ms not between 0 and 1500
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  -- Lock the actual revocable session, staff auth epoch/role and exact
  -- student manage grant. A stale token or weaker role cannot read data.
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

  -- Exact M-126 lock order: master epoch -> student's gate -> source row.
  -- FOR SHARE on gate and source conflicts with M-126 FOR UPDATE, so the
  -- returned record and CAS revision are one consistent DB transaction.
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M128_MASTER_EPOCH_MISSING' using errcode='23514';end if;

  select revision into v_revision from public.m059_student_write_gates
    where student_id=p_student_id for share;
  if not found then
    return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');
  end if;
  select * into v_student from public.students
    where id=p_student_id for share;
  if not found then
    return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');
  end if;

  -- The same revocable category-manage authority required by M-126.
  select grant_kind into v_grant
    from public.m124_student_create_grants
    where staff_id=v_actor and category=v_student.category
      and grant_kind='manage' for share;
  if v_grant is null then
    return jsonb_build_object('success',false,'code','STAFF_CATEGORY_DENIED');
  end if;

  -- Test-only hold keeps all locks active for an actual concurrent writer.
  if p_hold_ms>0 then perform pg_catalog.pg_sleep(p_hold_ms/1000.0);end if;

  return jsonb_build_object(
    'success',true,'actorId',v_actor,'studentId',v_student.id,
    'masterEpoch',v_epoch,'gateRevision',v_revision,
    'studentRecord',jsonb_build_object(
      'id',v_student.id,'code',v_student.code,'name',v_student.name,
      'level',v_student.level,'category',v_student.category,
      'displayAll',v_student.display_all,'isActive',v_student.is_active,
      'createdAt',v_student.created_at,'updatedAt',v_student.updated_at));
end;
$m128_read$;
reset role;

-- Public schema is a SECURITY INVOKER entrypoint; only service_role gets
-- EXECUTE. The private SECURITY DEFINER owner is nonlogin/non-BYPASSRLS.
create function public.m128_scoped_student_read(
  p_session_digest text,p_student_id uuid,p_hold_ms integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m128_wrapper$
  select m124_student_private.m128_scoped_student_read(
    p_session_digest,p_student_id,p_hold_ms);
$m128_wrapper$;
revoke all on function public.m128_scoped_student_read(text,uuid,integer)
  from public,anon,authenticated;
revoke all on function m124_student_private.m128_scoped_student_read(text,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.m128_scoped_student_read(text,uuid,integer)
  to service_role;
grant execute on function m124_student_private.m128_scoped_student_read(text,uuid,integer)
  to service_role;

-- Test-only proof that the reader genuinely holds PostgreSQL relation locks;
-- checked before asserting that a same-student M-126 write is blocked.
create function public.m128_gate_read_lock_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $m128_probe$
  select exists(select 1 from pg_catalog.pg_locks l
    where l.locktype='relation' and l.granted
      and l.mode='RowShareLock'
      and l.relation='public.m059_student_write_gates'::regclass
      and l.pid<>pg_catalog.pg_backend_pid());
$m128_probe$;
revoke all on function public.m128_gate_read_lock_active()
  from public,anon,authenticated;
grant execute on function public.m128_gate_read_lock_active()
  to service_role;

do $m128_post$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
      where oid='m124_student_private.m128_scoped_student_read(text,uuid,integer)'::regprocedure)
       is distinct from 'm124_student_owner'
    or exists(select 1 from pg_roles where rolname='m124_student_owner'
       and (rolsuper or rolbypassrls or rolcanlogin))
    or (select prosecdef from pg_proc
      where oid='public.m128_scoped_student_read(text,uuid,integer)'::regprocedure)
    or has_function_privilege('anon',
       'public.m128_scoped_student_read(text,uuid,integer)','EXECUTE')
    or has_function_privilege('authenticated',
       'public.m128_scoped_student_read(text,uuid,integer)','EXECUTE')
    or has_function_privilege('anon',
       'public.m128_gate_read_lock_active()','EXECUTE')
    or has_table_privilege('service_role','public.m124_student_create_grants','SELECT')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
    or has_table_privilege('m124_student_owner','public.student_report_draft_archives','INSERT')
  then raise exception 'M128_LEAST_PRIVILEGE_BROKEN'
    using errcode='23514';end if;
end;
$m128_post$;
commit;
notify pgrst,'reload schema';
