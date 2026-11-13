-- M-051 smoke: REAL academic-profile table and existing M-004 write
-- function, but synthetic data in a ROLLBACK-only CI transaction.
begin;
do $check$
begin
  if not (select relrowsecurity from pg_class
    where oid='public.m051_profile_write_receipts'::regclass)
    or has_table_privilege('anon','public.m051_profile_write_receipts','SELECT')
    or has_table_privilege('authenticated','public.m051_profile_write_receipts','INSERT')
    or has_column_privilege('service_role','public.m051_profile_write_receipts','payload_sha256','UPDATE')
    or not has_function_privilege('service_role',
      'public.m051_save_scoped_profile_candidate(text,uuid,text,integer,jsonb)','EXECUTE')
    or has_function_privilege('anon',
      'public.m051_save_scoped_profile_candidate(text,uuid,text,integer,jsonb)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m051_save_scoped_profile_candidate(text,uuid,text,integer,jsonb)','EXECUTE')
  then raise exception 'M051_PRIVATE_RECEIPT_OR_GRANTS_BROKEN';end if;
end;
$check$;

set local role service_role;
do $check$
declare
  v_digest text:=repeat('d',64);
  v_student uuid:='20000000-0000-4000-8000-000000000071';
  v_profile jsonb:=jsonb_build_object(
    'nis','M051-FICTITIOUS',
    'className','Kelas Fiktif',
    'birthPlace','Contoh',
    'birthDate','2014-05-12',
    'program','Reguler',
    'guardianName','Wali Fiktif',
    'guardianPhone','000000000',
    'guardianAddress','Alamat Fiktif',
    'registeredOn','2026-08-01'
  );
  v_result jsonb;
  v_rejected boolean;
begin
  if not public.m047_issue_staff_session(v_digest,
    '47000000-0000-4000-8000-000000000001')
  then raise exception 'M051_SESSION_TEST_SETUP_FAILED';end if;
  v_result:=public.m051_save_scoped_profile_candidate(v_digest,
    v_student,'m051-smoke-created',0,v_profile);
  if v_result->>'status'<>'created' or (v_result->>'version')::integer<>1
    or (select version from public.student_academic_profiles
      where student_id=v_student)<>1
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id='m051-smoke-created')<>1
  then raise exception 'M051_REAL_PROFILE_AND_AUDIT_NOT_ATOMIC';end if;

  v_result:=public.m051_save_scoped_profile_candidate(v_digest,
    v_student,'m051-smoke-created',0,v_profile);
  if v_result->>'status'<>'reused' or (v_result->>'version')::integer<>1
    or (select version from public.student_academic_profiles
      where student_id=v_student)<>1
  then raise exception 'M051_REPLAY_DUPLICATED_REAL_PROFILE';end if;

  v_rejected:=false;
  begin
    perform public.m051_save_scoped_profile_candidate(v_digest,
      v_student,'m051-smoke-created',0,
      v_profile||jsonb_build_object('guardianName','Different Fake Guardian'));
  exception when unique_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'M051_CHANGED_REPLAY_ACCEPTED';end if;

  v_rejected:=false;
  begin
    perform public.m051_save_scoped_profile_candidate(v_digest,
      v_student,'m051-smoke-stale',0,v_profile);
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected or exists(select 1 from public.m051_profile_write_receipts
      where request_id='m051-smoke-stale')
  then raise exception 'M051_VERSION_CONFLICT_NOT_ROLLED_BACK';end if;

  if public.m051_save_scoped_profile_candidate(repeat('f',64),
      v_student,'m051-smoke-unknown-session',1,v_profile) is not null
    or public.m051_save_scoped_profile_candidate(v_digest,
      '20000000-0000-4000-8000-000000000072',
      'm051-smoke-other-student',0,v_profile) is not null
  then raise exception 'M051_CROSS_STUDENT_OR_SESSION_BYPASS';end if;

  -- Force audit collision AFTER an existing profile update. Both real data
  -- update and receipt must be rolled back, not just the audit row.
  insert into m042_audit_prototype.academic_action_events
    (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
  values('47000000-0000-4000-8000-000000000001',
    'm051-smoke-audit-collision',repeat('0',24),
    'academic_profile_save','success','student_profile',v_student);
  v_rejected:=false;
  begin
    perform public.m051_save_scoped_profile_candidate(v_digest,
      v_student,'m051-smoke-audit-collision',1,
      v_profile||jsonb_build_object('className','DO_NOT_PERSIST'));
  exception when unique_violation then v_rejected:=true;
  end;
  if not v_rejected
    or exists(select 1 from public.m051_profile_write_receipts
      where request_id='m051-smoke-audit-collision')
    or (select class_name from public.student_academic_profiles
      where student_id=v_student)<>'Kelas Fiktif'
    or (select version from public.student_academic_profiles
      where student_id=v_student)<>1
  then raise exception 'M051_FAILED_AUDIT_PERSISTED_REAL_PROFILE_EDIT';end if;
end;
$check$;
reset role;
rollback;
