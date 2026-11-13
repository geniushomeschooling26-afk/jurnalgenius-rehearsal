-- M-052 smoke: rollback-only tests of the ACTUAL monthly attitude table
-- on disposable CI PostgreSQL. Never run against school databases.
begin;
do $check$
begin
  if not (select relrowsecurity from pg_class
      where oid='public.m052_attitude_write_receipts'::regclass)
    or has_table_privilege('anon','public.m052_attitude_write_receipts','SELECT')
    or has_table_privilege('authenticated','public.m052_attitude_write_receipts','INSERT')
    or has_table_privilege('service_role','public.m052_attitude_write_receipts','DELETE')
    or has_column_privilege('service_role','public.m052_attitude_write_receipts','payload_mac','UPDATE')
    or not has_column_privilege('service_role','public.m052_attitude_write_receipts','result_version','UPDATE')
    or has_function_privilege('anon',
      'public.m052_save_scoped_attitudes_candidate(text,uuid,date,text,integer,jsonb,text)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m052_save_scoped_attitudes_candidate(text,uuid,date,text,integer,jsonb,text)','EXECUTE')
    or not has_function_privilege('service_role',
      'public.m052_save_scoped_attitudes_candidate(text,uuid,date,text,integer,jsonb,text)','EXECUTE')
  then raise exception 'M052_RLS_OR_RPC_GRANT_LEAK';end if;
end;
$check$;

set local role service_role;
do $check$
declare
  admin_digest text:=repeat('c',64);
  auditor_digest text:=repeat('d',64);
  a uuid:='20000000-0000-4000-8000-000000000071';
  b uuid:='20000000-0000-4000-8000-000000000072';
  ym date:='2026-08-01';
  grades jsonb:=jsonb_build_object(
    'kerajinan','A','kesopanan','','kedisiplinan','B',
    'tanggungJawab',null,'toleransi','','komunikasi','C');
  outcome jsonb;
  target uuid;
  refused boolean;
begin
  if not public.m047_issue_staff_session(admin_digest,
      '47000000-0000-4000-8000-000000000001')
    or not public.m047_issue_staff_session(auditor_digest,
      '47000000-0000-4000-8000-000000000002')
  then raise exception 'M052_SYNTHETIC_SESSION_SETUP_FAILED';end if;

  outcome:=public.m052_save_scoped_attitudes_candidate(
    admin_digest,a,ym,'m052-smoke-first-save',0,grades,repeat('a',64));
  select id into target from public.student_monthly_attitudes
    where student_id=a and report_month=ym;
  if outcome->>'status'<>'created' or (outcome->>'version')::int<>1
    or outcome->>'month'<>'2026-08'
    or target is null
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id='m052-smoke-first-save'
        and target_type='student_attitudes' and target_id=target
        and action='academic_attitudes_save')<>1
  then raise exception 'M052_REAL_ATTITUDE_OR_AUDIT_NOT_CREATED';end if;

  outcome:=public.m052_save_scoped_attitudes_candidate(
    admin_digest,a,ym,'m052-smoke-first-save',0,grades,repeat('a',64));
  if outcome->>'status'<>'reused' or (outcome->>'version')::int<>1
    or (select version from public.student_monthly_attitudes
      where student_id=a and report_month=ym)<>1
  then raise exception 'M052_RETRY_DUPLICATED_GRADE';end if;

  refused:=false;
  begin
    perform public.m052_save_scoped_attitudes_candidate(
      admin_digest,a,ym,'m052-smoke-first-save',0,grades,repeat('b',64));
  exception when unique_violation then refused:=true;end;
  if not refused then raise exception 'M052_MAC_CHANGED_REPLAY_ALLOWED';end if;

  refused:=false;
  begin
    perform public.m052_save_scoped_attitudes_candidate(
      admin_digest,a,'2026-09-01','m052-smoke-first-save',0,grades,repeat('a',64));
  exception when unique_violation then refused:=true;end;
  if not refused then raise exception 'M052_MONTH_CHANGED_REPLAY_ALLOWED';end if;

  refused:=false;
  begin
    perform public.m052_save_scoped_attitudes_candidate(
      admin_digest,a,ym,'m052-smoke-stale',0,grades,repeat('a',64));
  exception when check_violation then refused:=true;end;
  if not refused
    or exists(select 1 from public.m052_attitude_write_receipts
      where request_id='m052-smoke-stale')
  then raise exception 'M052_STALE_REVISION_LEFT_RECEIPT';end if;

  if public.m052_save_scoped_attitudes_candidate(
      auditor_digest,b,ym,'m052-smoke-auditor',0,grades,repeat('a',64)) is not null
    or public.m052_save_scoped_attitudes_candidate(
      admin_digest,b,ym,'m052-smoke-other-student',0,grades,repeat('a',64)) is not null
    or public.m052_save_scoped_attitudes_candidate(
      repeat('e',64),a,ym,'m052-smoke-unknown-session',0,grades,repeat('a',64)) is not null
    or public.m052_save_scoped_attitudes_candidate(
      admin_digest,a,'2026-08-02','m052-smoke-bad-month',0,grades,repeat('a',64)) is not null
  then raise exception 'M052_SCOPE_OR_MONTH_VALIDATION_BYPASS';end if;

  -- Preexisting audit request ID forces failure AFTER original grade RPC
  -- has updated a REAL attitude row; its version/grades must roll back.
  insert into m042_audit_prototype.academic_action_events
    (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
  values('47000000-0000-4000-8000-000000000001',
    'm052-smoke-audit-collision',repeat('0',24),
    'academic_attitudes_save','success','student_attitudes',target);
  refused:=false;
  begin
    perform public.m052_save_scoped_attitudes_candidate(
      admin_digest,a,ym,'m052-smoke-audit-collision',1,
      jsonb_set(grades,'{kerajinan}','"D"'::jsonb),repeat('f',64));
  exception when unique_violation then refused:=true;end;
  if not refused
    or exists(select 1 from public.m052_attitude_write_receipts
      where request_id='m052-smoke-audit-collision')
    or (select version from public.student_monthly_attitudes
      where student_id=a and report_month=ym)<>1
    or (select kerajinan from public.student_monthly_attitudes
      where student_id=a and report_month=ym)<>'A'
  then raise exception 'M052_AUDIT_FAILURE_DID_NOT_ROLLBACK_GRADES';end if;

  if exists(select 1 from public.student_monthly_attitudes where student_id=b)
    or (select count(*) from public.m052_attitude_write_receipts)<>1
  then raise exception 'M052_UNAUTHORIZED_WRITE_LEFT_ROWS';end if;
end;
$check$;
reset role;
rollback;
