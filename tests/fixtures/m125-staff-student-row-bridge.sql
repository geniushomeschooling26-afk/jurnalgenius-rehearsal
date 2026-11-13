-- M-125 DOCKER ONLY: source-backed student create row for M-125 Preview.
-- NEVER DEPLOY to school Supabase, hosted staging or Production. The active
-- Preview code stays default-OFF and exact pinned fixture is test-only.
begin;
do $m125_pre$
begin
  if to_regprocedure('public.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)') is null
    or to_regprocedure('public.m116_master_list_for_staff(text,text)') is null
  then raise exception 'M125_REQUIRES_M124_M123' using errcode='23514';end if;
  if has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M125_DIRECT_STUDENT_DML_REOPENED'
    using errcode='23514';end if;
  if not has_table_privilege('service_role','public.students','SELECT')
  then raise exception 'M125_SOURCE_ROW_READ_REQUIRED'
    using errcode='23514';end if;
end;
$m125_pre$;

-- Invoker wrapper calls restricted M-124 definer and reads the created source
-- row within the SAME PostgREST transaction. It does not accept actorId,
-- studentId, supplied timestamp, or a browser-asserted student snapshot.
create function public.m125_student_create_with_row(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text,p_hold_ms integer
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m125_wrapper$
declare
  v_result jsonb;
  v_row public.students%rowtype;
begin
  v_result:=public.m124_guarded_student_create(
    p_session_digest,p_code,p_name,p_level,p_category,p_display_all,
    p_request_id,p_hold_ms);
  if v_result is null or jsonb_typeof(v_result)<>'object'
  then raise exception 'M125_INVALID_RESTRICTED_WRITER_RESULT'
    using errcode='23514';end if;
  if v_result->>'success'<>'true' then
    if v_result->>'success'='false'
      and v_result->>'code' in (
        'STAFF_CREATE_DENIED','INVALID_INPUT','STUDENT_DUPLICATE')
    then return v_result;end if;
    raise exception 'M125_UNTRUSTED_DENIAL' using errcode='23514';
  end if;
  if v_result->>'studentId' is null
  then raise exception 'M125_MISSING_SOURCE_ID'
    using errcode='23514';end if;

  select s.* into strict v_row from public.students s
    where s.id=(v_result->>'studentId')::uuid;
  if v_row.code is distinct from p_code
    or v_row.name is distinct from p_name
    or v_row.level is distinct from p_level
    or v_row.category is distinct from p_category
    or v_row.display_all is distinct from p_display_all
    or v_row.is_active is distinct from true
  then raise exception 'M125_SOURCE_ROW_MISMATCH'
    using errcode='23514';end if;
  return v_result||jsonb_build_object(
    'studentRecord',jsonb_build_object(
      'id',v_row.id,'code',v_row.code,'name',v_row.name,
      'level',v_row.level,'category',v_row.category,
      'displayAll',v_row.display_all,'isActive',v_row.is_active,
      'createdAt',v_row.created_at,'updatedAt',v_row.updated_at));
end;
$m125_wrapper$;
revoke all on function public.m125_student_create_with_row(
  text,text,text,text,text,boolean,text,integer)
  from public,anon,authenticated;
grant execute on function public.m125_student_create_with_row(
  text,text,text,text,text,boolean,text,integer) to service_role;

do $m125_post$
begin
  if (select prosecdef from pg_proc
    where oid='public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)'::regprocedure)
    or has_function_privilege('anon',
      'public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)','EXECUTE')
    or not has_function_privilege('service_role',
      'public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)','EXECUTE')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
  then raise exception 'M125_PRIVILEGE_BOUNDARY_BROKEN'
    using errcode='23514';end if;
end;
$m125_post$;
commit;
notify pgrst,'reload schema';
