-- Test with isolated PostgreSQL fixture only; never run this fixture in production.
-- Requires local migrations: core_schema.sql, counselor_report_foundation.sql.
begin;

do $$
begin
  if not exists (
    select 1 from pg_class where oid = 'public.counselor_reports'::regclass and relrowsecurity
  ) then raise exception 'counselor_reports RLS must be enabled'; end if;
  if not exists (
    select 1 from pg_class where oid = 'public.counselor_report_events'::regclass and relrowsecurity
  ) then raise exception 'counselor_report_events RLS must be enabled'; end if;
  if has_table_privilege('anon','public.counselor_reports','SELECT')
    or has_table_privilege('authenticated','public.counselor_reports','SELECT')
    or has_table_privilege('anon','public.counselor_report_events','SELECT')
    or has_table_privilege('authenticated','public.counselor_report_events','SELECT')
  then raise exception 'Private reports must not be readable by browser DB roles'; end if;
  if not has_table_privilege('service_role','public.counselor_reports','SELECT')
    or not has_table_privilege('service_role','public.counselor_report_events','INSERT')
  then raise exception 'Server-role expected grants are missing'; end if;
  if has_table_privilege('service_role','public.counselor_report_events','UPDATE')
    or has_table_privilege('service_role','public.counselor_report_events','DELETE')
  then raise exception 'Audit events must be append-only for service_role'; end if;
end $$;

insert into public.teachers (id, code, name)
values ('10000000-0000-4000-8000-000000000001', 'counselor-fixture', 'Counselor Fixture');
insert into public.students (id, code, name, level, category)
values ('20000000-0000-4000-8000-000000000001', 'SDFIX001', 'Student Fixture', 'SD', 'SD');

insert into public.counselor_reports (
  id, student_id, counselor_teacher_id, report_month,
  behavior_description, follow_up_plan, status
) values (
  '30000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '2026-09-01', '', '', 'draft'
);

insert into public.counselor_report_events (
  report_id, actor_role, actor_teacher_id, action, report_version
) values (
  '30000000-0000-4000-8000-000000000001',
  'counselor', '10000000-0000-4000-8000-000000000001', 'created', 1
);

do $$
declare rejected boolean;
begin
  rejected := false;
  begin
    insert into public.counselor_reports (student_id,counselor_teacher_id,report_month)
    values ('20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001','2026-09-01');
  exception when unique_violation then rejected := true;
  end;
  if not rejected then raise exception 'Duplicate student-month was accepted'; end if;

  rejected := false;
  begin
    insert into public.counselor_reports (student_id,counselor_teacher_id,report_month)
    values ('20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001','2026-09-02');
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Non-first-day report month was accepted'; end if;

  rejected := false;
  begin
    update public.counselor_reports set status='submitted'
    where id='30000000-0000-4000-8000-000000000001';
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Empty submitted report was accepted'; end if;

  rejected := false;
  begin
    update public.counselor_reports
    set behavior_description='Test description', follow_up_plan='Test follow up',
      status='verified'
    where id='30000000-0000-4000-8000-000000000001';
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Verified report without verified_at was accepted'; end if;
end $$;

update public.counselor_reports
set behavior_description='Test description', follow_up_plan='Test follow up',
    status='submitted', version=2
where id='30000000-0000-4000-8000-000000000001';

do $$
begin
  if not exists (
    select 1 from public.counselor_reports
    where id='30000000-0000-4000-8000-000000000001'
      and status='submitted' and version=2
  ) then raise exception 'Valid submitted report was not preserved'; end if;
end $$;

rollback;
