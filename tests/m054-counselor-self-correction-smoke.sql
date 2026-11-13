-- M-054 isolated SQL smoke; entire fixture transaction is ROLLED BACK.
begin;
do $verify$
begin
 if not (select relrowsecurity from pg_class where oid='public.m054_counselor_correction_receipts'::regclass)
    or has_table_privilege('anon','public.m054_counselor_correction_receipts','SELECT')
    or has_table_privilege('authenticated','public.m054_counselor_correction_receipts','INSERT')
    or has_table_privilege('service_role','public.m054_counselor_correction_receipts','DELETE')
    or has_column_privilege('service_role','public.m054_counselor_correction_receipts','report_id','UPDATE')
    or has_function_privilege('anon','public.m054_reopen_submitted_counselor_candidate(uuid,uuid,integer,text)','EXECUTE')
    or has_function_privilege('authenticated','public.m054_reopen_submitted_counselor_candidate(uuid,uuid,integer,text)','EXECUTE')
 then raise exception 'M054_ROLE_GRANTS_BROKEN'; end if;
end;
$verify$;
set local role service_role;
do $check$
declare
 t uuid:='10000000-0000-4000-8000-000000000072';
 other uuid:='10000000-0000-4000-8000-000000000071';
 student uuid:='20000000-0000-4000-8000-000000000072';
 report uuid;
 r jsonb;
 rejected boolean;
begin
 r:=public.counselor_write_report(t,'create',jsonb_build_object(
  'studentId',student,'month','2026-07-01',
  'behaviorDescription','Fiktif awal M054','followUpPlan','Saran fiktif M054'));
 if r->>'success'<>'true' then raise exception 'M054_CREATE_FAILED: %',r;end if;
 report:=(r->'data'->>'id')::uuid;
 r:=public.counselor_write_report(t,'submit',
  jsonb_build_object('reportId',report,'expectedVersion',1));
 if r->'data'->>'status'<>'submitted' then raise exception 'M054_SUBMIT_FAILED: %',r;end if;
 if (select count(*) from public.counselor_reports
  where id=report and status='submitted')<>1
 then raise exception 'M054_SUBMITTED_NOT_VISIBLE';end if;

 r:=public.m054_reopen_submitted_counselor_candidate(other,report,2,'m054-wrong-owner');
 if r->>'code'<>'REPORT_NOT_FOUND'
   or exists(select 1 from public.m054_counselor_correction_receipts
     where request_id='m054-wrong-owner')
 then raise exception 'M054_DIFFERENT_COUNSELOR_REOPENED_REPORT';end if;

 r:=public.m054_reopen_submitted_counselor_candidate(t,report,2,'m054-smoke-reopen');
 if r->>'status'<>'created' or (r->>'version')::int<>3
    or (select status from public.counselor_reports where id=report)<>'draft'
    or (select count(*) from public.counselor_report_events
      where report_id=report and action='reopened_for_correction'
        and report_version=3 and actor_role='counselor'
        and actor_teacher_id=t)<>1
 then raise exception 'M054_REOPEN_AND_AUDIT_NOT_ATOMIC';end if;
 r:=public.m054_reopen_submitted_counselor_candidate(t,report,2,'m054-smoke-reopen');
 if r->>'status'<>'reused' or (r->>'version')::int<>3
    or (select count(*) from public.counselor_report_events
      where report_id=report and action='reopened_for_correction')<>1
 then raise exception 'M054_DUPLICATE_REOPEN_WRITTEN';end if;

 rejected:=false;
 begin
  perform public.m054_reopen_submitted_counselor_candidate(
    t,report,2,'m054-other-stale');
 exception when check_violation then rejected:=true;end;
 if not rejected or exists(select 1 from public.m054_counselor_correction_receipts
  where request_id='m054-other-stale')
 then raise exception 'M054_STALE_REOPEN_PERSISTED_RECEIPT';end if;

 rejected:=false;
 begin
  perform public.m054_reopen_submitted_counselor_candidate(
    t,report,3,'m054-smoke-reopen');
 exception when unique_violation then rejected:=true;end;
 if not rejected then raise exception 'M054_REQUEST_ID_REUSED_FOR_DIFFERENT_VERSION';end if;

 if exists(select 1 from public.counselor_reports
  where id=report and status in ('submitted','verified'))
 then raise exception 'M054_DRAFT_STILL_INCLUDED_AFTER_REOPEN';end if;

 r:=public.counselor_write_report(t,'edit',jsonb_build_object(
  'reportId',report,'expectedVersion',3,
  'behaviorDescription','Fiktif setelah koreksi M054',
  'followUpPlan','Saran koreksi M054'));
 if r->'data'->>'status'<>'draft' or (r->'data'->>'version')::int<>4
 then raise exception 'M054_EDIT_DRAFT_FAILED';end if;
 r:=public.counselor_write_report(t,'submit',jsonb_build_object(
  'reportId',report,'expectedVersion',4));
 if r->'data'->>'status'<>'submitted' or (r->'data'->>'version')::int<>5
    or (select behavior_description from public.counselor_reports
      where id=report)<>'Fiktif setelah koreksi M054'
 then raise exception 'M054_RESUBMIT_WITH_CORRECTION_FAILED';end if;

 -- Historical verified reports cannot be reopened even by their owner.
 rejected:=false;
 begin
  perform public.m054_reopen_submitted_counselor_candidate(
    t,'50000000-0000-4000-8000-000000000073',1,
    'm054-historical-verified');
 exception when check_violation then rejected:=true;end;
 if not rejected or exists(select 1 from public.m054_counselor_correction_receipts
     where request_id='m054-historical-verified')
 then raise exception 'M054_HISTORICAL_VERIFIED_REOPENED';end if;

 -- Deactivated counselors cannot reopen their own submitted reports.
 update public.teachers set is_active=false where id=t;
 r:=public.m054_reopen_submitted_counselor_candidate(
   t,report,5,'m054-inactive-teacher');
 if r->>'code'<>'COUNSELOR_INACTIVE'
   or exists(select 1 from public.m054_counselor_correction_receipts
     where request_id='m054-inactive-teacher')
 then raise exception 'M054_INACTIVE_TEACHER_REOPENED';end if;
 update public.teachers set is_active=true where id=t;
end;
$check$;
reset role;

-- Force the next audit event to fail after a write would have been made.
-- This constraint is only in this transaction. It never reaches PostgREST
-- or any school database.
alter table public.counselor_report_events
 add constraint m054_smoke_simulate_audit_failure
 check (action <> 'reopened_for_correction' or report_version<>6);

set local role service_role;
do $check$
declare
 t uuid:='10000000-0000-4000-8000-000000000072';
 report uuid;
 rejected boolean:=false;
begin
 select id into report from public.counselor_reports
 where student_id='20000000-0000-4000-8000-000000000072'
   and report_month='2026-07-01';
 begin
  perform public.m054_reopen_submitted_counselor_candidate(
    t,report,5,'m054-audit-fails');
 exception when check_violation then rejected:=true;end;
 if not rejected or (select status from public.counselor_reports
    where id=report)<>'submitted'
    or (select version from public.counselor_reports
    where id=report)<>5
    or exists(select 1 from public.m054_counselor_correction_receipts
      where request_id='m054-audit-fails')
 then raise exception 'M054_AUDIT_FAILURE_DID_NOT_ROLLBACK_REOPEN';end if;
end;
$check$;
reset role;
rollback;
