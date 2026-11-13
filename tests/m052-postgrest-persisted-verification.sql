-- M-052 verify committed PostgREST test results from isolated CI PostgreSQL.
-- NOT a migration; must run only AFTER tests/postgrest-m052-real-attitudes.test.mjs.
do $verify$
declare
  a uuid:='20000000-0000-4000-8000-000000000071';
  b uuid:='20000000-0000-4000-8000-000000000072';
  august uuid;
  september uuid;
  n integer;
begin
  select id into august from public.student_monthly_attitudes
    where student_id=a and report_month='2026-08-01' and version=2;
  select id into september from public.student_monthly_attitudes
    where student_id=a and report_month='2026-09-01' and version=1;
  if august is null or september is null or august=september
    or exists(select 1 from public.student_monthly_attitudes where student_id=b)
  then raise exception 'M052_MONTH_OR_STUDENT_ISOLATION_FAILED';end if;

  if (select count(*) from public.m052_attitude_write_receipts
      where request_id='m052-integration-create-aug'
        and result_version=1 and attitude_id=august)<>1
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id='m052-integration-create-aug'
        and action='academic_attitudes_save'
        and target_type='student_attitudes' and target_id=august)<>1
  then raise exception 'M052_RETRY_DUPLICATED_AUDIT_OR_ATTITUDE_ROW';end if;

  select count(*) into n from public.m052_attitude_write_receipts
    where request_id like 'm052-integration-cas-%'
      and result_version=2 and attitude_id=august;
  if n<>1
    or (select count(*) from m042_audit_prototype.academic_action_events
        where request_id like 'm052-integration-cas-%'
          and action='academic_attitudes_save'
          and target_type='student_attitudes' and target_id=august)<>1
  then raise exception 'M052_CAS_RACE_CREATED_DUPLICATE_AUDIT';end if;

  if (select count(*) from public.m052_attitude_write_receipts
      where request_id='m052-integration-create-sep'
        and result_version=1 and attitude_id=september)<>1
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id='m052-integration-create-sep'
        and action='academic_attitudes_save'
        and target_type='student_attitudes' and target_id=september)<>1
  then raise exception 'M052_SEPTEMBER_AUDIT_SCOPE_INCORRECT';end if;

  if (select count(*) from public.m052_attitude_write_receipts)<>3
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id like 'm052-integration-%')<>3
    or exists(select 1 from public.m052_attitude_write_receipts
      where request_id in ('m052-integration-forbidden-auditor',
        'm052-integration-forbidden-student'))
    or exists(select 1 from m042_audit_prototype.academic_action_events
      where request_id in ('m052-integration-forbidden-auditor',
        'm052-integration-forbidden-student'))
  then raise exception 'M052_DENIED_OR_REPLAY_REQUEST_LEFT_AUDIT_OR_RECEIPT';end if;
  raise notice 'M052: 12 identical requests=1 saved+audit; 6 CAS=1 winner; distinct month audit IDs verified';
end;
$verify$;
