-- M-107 Docker-only repair for the M-082 epoch reader after privilege cutover.
-- NEVER RUN ON SCHOOL SUPABASE. Synthetic postgres SECURITY DEFINER only.
-- PostgreSQL SELECT FOR SHARE needs UPDATE on at least one column, but
-- service_role must NOT regain direct UPDATE on m082_master_epoch.
begin;
revoke execute on function public.m082_read_hold(uuid,uuid,integer)
  from service_role;

create function public.m107_guarded_epoch_read_hold(
  p_session_digest text,p_student_id uuid,p_teacher_id uuid,
  p_hold_seconds integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m107reader$
declare v_actor uuid;v_epoch bigint;v_student text;v_teacher text;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null or p_teacher_id is null
    or p_hold_seconds is null or p_hold_seconds not between 1 and 5
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  -- The staff session, identity and exact pupil grant stay locked until
  -- the reader has finished. No caller-supplied actor/role/scope is trusted.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g
    on g.staff_id=t.staff_id and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;
  perform public.m059_take_student_gate(p_student_id);
  select name into v_student from public.students where id=p_student_id;
  select name into v_teacher from public.teachers where id=p_teacher_id;
  if v_student is null or v_teacher is null then
    return jsonb_build_object('success',false,'code','SOURCE_NOT_FOUND');end if;
  perform pg_catalog.pg_sleep(p_hold_seconds::double precision);
  return jsonb_build_object('success',true,'epoch',v_epoch,
    'studentName',v_student,'teacherName',v_teacher,'actorId',v_actor);
end;
$m107reader$;
revoke all on function public.m107_guarded_epoch_read_hold(
  text,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.m107_guarded_epoch_read_hold(
  text,uuid,uuid,integer) to service_role;

do $check$
begin
  if has_table_privilege('service_role','public.m082_master_epoch','UPDATE')
    or has_any_column_privilege('service_role',
      'public.m082_master_epoch','UPDATE') then
    raise exception 'M107_EPOCH_DIRECT_UPDATE_REOPENED' using errcode='23514';
  end if;
  if has_function_privilege('service_role',
    'public.m082_read_hold(uuid,uuid,integer)','EXECUTE') then
    raise exception 'M107_OLD_INVOKER_READER_STILL_EXPOSED' using errcode='23514';
  end if;
  if not has_function_privilege('service_role',
    'public.m107_guarded_epoch_read_hold(text,uuid,uuid,integer)','EXECUTE') then
    raise exception 'M107_SCOPED_READER_NOT_GRANTED' using errcode='23514';
  end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
