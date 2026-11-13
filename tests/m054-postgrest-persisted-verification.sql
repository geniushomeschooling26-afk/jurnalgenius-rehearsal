-- M-054 authoritative committed-state verification in disposable CI.
-- Run after tests/postgrest-m054-counselor-correction.test.mjs.
do $verify$
declare
  v_report uuid;
  v_teacher uuid:='10000000-0000-4000-8000-000000000072';
  v_student uuid:='20000000-0000-4000-8000-000000000072';
begin
  select id into v_report from public.counselor_reports
    where student_id=v_student and report_month='2026-07-01';
  if v_report is null
    or (select version from public.counselor_reports where id=v_report)<>6
    or (select status from public.counselor_reports where id=v_report)<>'draft'
    or (select behavior_description from public.counselor_reports
      where id=v_report)<>'M054_CORRECTED_DESCRIPTION'
  then raise exception 'M054_FINAL_CORRECTION_NOT_DRAFT_OR_WRONG_VERSION';end if;

  if (select count(*) from public.counselor_report_events
    where report_id=v_report and action='reopened_for_correction'
      and actor_role='counselor' and actor_teacher_id=v_teacher)<>2
    or (select count(*) from public.counselor_report_events
      where report_id=v_report)<>6
    or (select count(*) from public.m054_counselor_correction_receipts
      where report_id=v_report)<>2
  then raise exception 'M054_CONCURRENT_AUDIT_OR_RECEIPT_COUNT_MISMATCH';end if;

  if (select count(*) from public.m054_counselor_correction_receipts
    where report_id=v_report and request_id='m054-real-duplicate-reopen'
      and expected_version=2 and result_version=3)<>1
    or (select count(*) from public.m054_counselor_correction_receipts
      where report_id=v_report and request_id like 'm054-real-cas-%'
      and expected_version=5 and result_version=6)<>1
  then raise exception 'M054_REOPEN_REPLAY_OR_CAS_INCONSISTENT';end if;

  if exists(select 1 from public.m054_counselor_correction_receipts
      where request_id in ('m054-wrong-owner-request','m054-stale-reopen',
      'm054-draft-cannot-reopen'))
    or exists(select 1 from public.counselor_reports
      where id=v_report and status in ('submitted','verified'))
  then raise exception 'M054_FORBIDDEN_REOPEN_CREATED_DATA_OR_REPUBLISHED';end if;

  raise notice 'M-054: 10 retries -> 1 reopen, 6 CAS -> 1 reopen; audit=2 and withheld from new parent-preview';
end;
$verify$;
