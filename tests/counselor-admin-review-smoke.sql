-- M-003 smoke tests. Roll back all example data. Only run in disposable CI DB.
begin;
insert into public.teachers (id,code,name)
 values ('10000000-0000-4000-8000-000000000004','counselor-admin-test','Konselor Penguji');
insert into public.students (id,code,name,level,category)
 values ('20000000-0000-4000-8000-000000000004','REVIEWFIX004','Siswa Penguji','SD','SD');
insert into public.counselor_reports (
  id,student_id,counselor_teacher_id,report_month,behavior_description,
  follow_up_plan,status,version
) values
 ('30000000-0000-4000-8000-000000000004',
 '20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004',
 '2026-10-01','Observasi uji','Tindak lanjut uji','submitted',2);

do $$
declare
 r jsonb;
 v_count integer;
begin
  if has_function_privilege('anon','public.admin_review_counselor_report(uuid,text,integer,text)','EXECUTE')
  or has_function_privilege('authenticated','public.admin_review_counselor_report(uuid,text,integer,text)','EXECUTE')
  then raise exception 'Admin review RPC accessible to anon/authenticated'; end if;

  r := public.admin_review_counselor_report(
    '30000000-0000-4000-8000-000000000004','request_revision',2,'');
  if r->>'code' <> 'REVISION_NOTE_REQUIRED'
  then raise exception 'Blank revision reason accepted: %',r; end if;

  r := public.admin_review_counselor_report(
    '30000000-0000-4000-8000-000000000004','request_revision',2,'Perjelas perilaku teramati');
  if r->>'success'<>'true' or r->'data'->>'status'<>'revision_requested'
     or (r->'data'->>'version')::integer<>3
  then raise exception 'Review revision failed: %',r; end if;

  select count(*) into v_count from public.counselor_report_events
  where report_id='30000000-0000-4000-8000-000000000004'
    and action='revision_requested' and actor_role='academic_admin';
  if v_count<>1 then raise exception 'Revision audit event missing'; end if;

  r := public.admin_review_counselor_report(
    '30000000-0000-4000-8000-000000000004','verify',3,'');
  if r->>'code'<>'REPORT_NOT_SUBMITTED'
  then raise exception 'Revision-pending report was verified: %',r; end if;

  -- Counselor updates and resubmits the report before admin may verify.
  r := public.counselor_write_report(
    '10000000-0000-4000-8000-000000000004','edit',
    jsonb_build_object('reportId','30000000-0000-4000-8000-000000000004',
      'expectedVersion',3,'behaviorDescription','Observasi direvisi',
      'followUpPlan','Tindak lanjut direvisi'));
  if r->>'success'<>'true' or r->'data'->>'status'<>'draft'
  then raise exception 'Counselor revision edit failed: %',r; end if;
  r := public.counselor_write_report(
    '10000000-0000-4000-8000-000000000004','submit',
    jsonb_build_object('reportId','30000000-0000-4000-8000-000000000004','expectedVersion',4));
  if r->>'success'<>'true' or r->'data'->>'status'<>'submitted'
  then raise exception 'Counselor resubmit failed: %',r; end if;

  r := public.admin_review_counselor_report(
    '30000000-0000-4000-8000-000000000004','verify',4,'');
  if r->>'code'<>'VERSION_CONFLICT'
  then raise exception 'Stale decision accepted: %',r; end if;
  r := public.admin_review_counselor_report(
    '30000000-0000-4000-8000-000000000004','verify',5,'');
  if r->>'success'<>'true' or r->'data'->>'status'<>'verified'
    or (r->'data'->>'version')::integer<>6
    or r->'data'->>'verifiedAt'='null'
  then raise exception 'Verification failed: %',r; end if;

  if not exists (
    select 1 from public.counselor_reports
    where id='30000000-0000-4000-8000-000000000004'
    and verified_at is not null and verified_by='academic_admin'
    and revision_note=''
  ) then raise exception 'Verification metadata incorrect'; end if;

  r := public.admin_review_counselor_report(
    '30000000-0000-4000-8000-000000000004','request_revision',6,'Another change');
  if r->>'code'<>'REPORT_NOT_SUBMITTED'
  then raise exception 'Final report allowed repeated review: %',r; end if;

  select count(*) into v_count from public.counselor_report_events
  where report_id='30000000-0000-4000-8000-000000000004'
    and actor_role='academic_admin' and action='verified' and report_version=6;
  if v_count<>1 then raise exception 'Verification audit event missing'; end if;
end $$;
rollback;
