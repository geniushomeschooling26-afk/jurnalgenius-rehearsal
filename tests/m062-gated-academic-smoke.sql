-- M-062 disposable PostgreSQL smoke. ALL writes ROLLBACK.
begin;
do $permissions$
begin
  if has_function_privilege('anon',
    'public.m062_save_academic_with_student_gate(uuid,text,date,integer,jsonb)','EXECUTE')
    or has_function_privilege('authenticated',
    'public.m062_save_academic_with_student_gate(uuid,text,date,integer,jsonb)','EXECUTE')
    or not has_function_privilege('service_role',
    'public.m062_save_academic_with_student_gate(uuid,text,date,integer,jsonb)','EXECUTE')
  then raise exception 'M062_RPC_EXECUTE_LEAK';end if;
end;
$permissions$;

set local role service_role;
do $smoke$
declare
  a uuid:='20000000-0000-4000-8000-000000000071';
  b uuid:='20000000-0000-4000-8000-000000000072';
  v_profile jsonb:=jsonb_build_object(
    'nis','M062-A','className','5','birthPlace','Bandung',
    'birthDate','2014-02-01','program','Reguler',
    'guardianName','M062_WALI_FIKTIF_A','guardianPhone','000000',
    'guardianAddress','Alamat Fiktif','registeredOn','2026-01-01');
  v_grades jsonb:=jsonb_build_object(
    'kerajinan','A','kesopanan','B','kedisiplinan','A',
    'tanggungJawab','B','toleransi','A','komunikasi','B');
  result jsonb;
  original_profile integer;
  original_attitude integer;
  gate_before bigint;
  expected_gate bigint;
begin
  original_profile:=coalesce((select version from public.student_academic_profiles
    where student_id=a),0);
  original_attitude:=coalesce((select version from public.student_monthly_attitudes
    where student_id=a and report_month='2026-12-01'),0);
  gate_before:=public.m059_take_student_gate(a);
  expected_gate:=gate_before;

  result:=public.m062_save_academic_with_student_gate(a,'profile',null,
    original_profile,v_profile);
  expected_gate:=expected_gate+1;
  if result->>'success'<>'true'
    or (result->>'gateRevision')::bigint<>expected_gate
    or (result->>'version')::integer<>original_profile+1
    or (select guardian_name from public.student_academic_profiles
       where student_id=a)<>'M062_WALI_FIKTIF_A'
  then raise exception 'M062_PROFILE_CAS_WRITE_FAILED %',result;end if;

  result:=public.m062_save_academic_with_student_gate(a,'profile',null,
    original_profile,v_profile);
  if result->>'code'<>'VERSION_CONFLICT' then
    raise exception 'M062_STALE_PROFILE_NOT_REJECTED %',result;end if;
  if (select revision from public.m059_student_write_gates
      where student_id=a)<>expected_gate
  then raise exception 'M062_STALE_PROFILE_INCREMENTED_GATE';end if;

  result:=public.m062_save_academic_with_student_gate(a,'attitudes',
    '2026-12-01',original_attitude,v_grades);
  expected_gate:=expected_gate+1;
  if result->>'success'<>'true'
    or (result->>'gateRevision')::bigint<>expected_gate
    or (result->>'version')::integer<>original_attitude+1
  then raise exception 'M062_ATTITUDE_CAS_WRITE_FAILED %',result;end if;

  result:=public.m062_save_academic_with_student_gate(a,'attitudes',
    '2026-12-01',original_attitude,v_grades);
  if result->>'code'<>'VERSION_CONFLICT' then
    raise exception 'M062_STALE_ATTITUDE_NOT_REJECTED %',result;end if;

  result:=public.m062_save_academic_with_student_gate(a,'attitudes',
    '2026-12-01',original_attitude+1,v_grades||'{"kerajinan":"Z"}'::jsonb);
  if result->>'code'<>'INVALID_GRADE' then
    raise exception 'M062_BAD_GRADE_NOT_REJECTED %',result;end if;
  if (select revision from public.m059_student_write_gates
      where student_id=a)<>expected_gate
  then raise exception 'M062_INVALID_GRADE_INCREMENTED_GATE';end if;

  result:=public.m062_save_academic_with_student_gate(a,'profile',
    '2026-12-01',original_profile+1,v_profile);
  if result->>'code'<>'INVALID_INPUT' then
    raise exception 'M062_PROFILE_MONTH_NOT_REJECTED %',result;end if;

  -- Same student inactive must not be modified; no gate increments.
  update public.students set is_active=false where id=a;
  result:=public.m062_save_academic_with_student_gate(a,'profile',null,
    original_profile+1,v_profile);
  if result->>'code'<>'STUDENT_INACTIVE_OR_MISSING'
    or (select revision from public.m059_student_write_gates
       where student_id=a)<>expected_gate
  then raise exception 'M062_INACTIVE_STUDENT_WROTE %',result;end if;
  update public.students set is_active=true where id=a;

  result:=public.m062_save_academic_with_student_gate(b,'attitudes',
    '2026-12-01',coalesce((select version from public.student_monthly_attitudes
      where student_id=b and report_month='2026-12-01'),0),v_grades);
  if result->>'success'<>'true'
    or (select revision from public.m059_student_write_gates
      where student_id=a)<>expected_gate
  then raise exception 'M062_CROSS_STUDENT_GATE_LEAK %',result;end if;
  raise notice 'M062 smoke: profile CAS, grade CAS, invalid, inactive and different student passed (rollback)';
end;
$smoke$;
reset role;
rollback;
