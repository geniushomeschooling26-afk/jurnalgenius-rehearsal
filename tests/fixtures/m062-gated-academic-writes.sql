-- M-062: CI-ONLY gated academic writer candidate. NOT a school migration.
-- Uses existing CAS-validated profile and attitude RPCs behind M-059's
-- cooperative one-row-per-student gate; uncoordinated routes still bypass it.
begin;
create function public.m062_save_academic_with_student_gate(
  p_student_id uuid,
  p_kind text,
  p_month date,
  p_expected_version integer,
  p_data jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m062$
declare
  v_active boolean;
  v_result jsonb;
  v_revision bigint;
begin
  if p_student_id is null or p_kind is null
    or p_kind not in ('profile','attitudes')
    or p_expected_version is null or p_expected_version<0
    or p_data is null or jsonb_typeof(p_data)<>'object'
    or (p_kind='profile' and p_month is not null)
    or (p_kind='attitudes' and (p_month is null
       or p_month<>date_trunc('month',p_month)::date))
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  -- The gate MUST be taken before checking whether profile/attitude exists:
  -- row locks on an absent academic record cannot prevent competing INSERT.
  perform public.m059_take_student_gate(p_student_id);
  select is_active into v_active from public.students where id=p_student_id;
  if not found or not coalesce(v_active,false) then
    return jsonb_build_object('success',false,'code','STUDENT_INACTIVE_OR_MISSING');
  end if;

  if p_kind='profile' then
    v_result:=public.admin_save_student_academic_profile(
      p_student_id,p_expected_version,p_data);
  else
    v_result:=public.admin_save_monthly_attitudes(
      p_student_id,p_month,p_expected_version,p_data);
  end if;

  if coalesce(v_result->>'success','false')<>'true' then
    -- Existing CAS/validation RPCs returned a rejection: do not increment
    -- gate revision or produce a success receipt/audit.
    return jsonb_build_object('success',false,'code',
      coalesce(v_result->>'code','WRITE_REJECTED'));
  end if;

  update public.m059_student_write_gates
  set revision=revision+1,updated_at=clock_timestamp()
  where student_id=p_student_id
  returning revision into v_revision;
  if not found then
    raise exception 'M062_GATE_REVISION_MISSING' using errcode='23514';
  end if;

  return jsonb_build_object('success',true,'kind',p_kind,
    'studentId',p_student_id,'version',(v_result->>'version')::integer,
    'gateRevision',v_revision);
end;
$m062$;
revoke all on function public.m062_save_academic_with_student_gate(
  uuid,text,date,integer,jsonb) from public,anon,authenticated;
grant execute on function public.m062_save_academic_with_student_gate(
  uuid,text,date,integer,jsonb) to service_role;
commit;
