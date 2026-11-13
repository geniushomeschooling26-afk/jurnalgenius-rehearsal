-- M-009: verify private draft archive metadata and fail-closed data completeness.
-- All rows synthetic, entire transaction rolls back.
begin;
insert into public.students(id,code,name,level,category)
values('20000000-0000-4000-8000-000000000033','ARCHIVEFIX33','Siswa Fiktif','SD','SD');
do $$
declare
 payload jsonb := '{"reportType":"internal_preview","finalized":false,"issuable":false,"student":{"id":"20000000-0000-4000-8000-000000000033"},"month":"2026-10","activityTruncated":false,"activities":[],"journalEntryCounts":{"Hadir":0,"Izin":0,"Sakit":0,"Alpa":0}}'::jsonb;
 test_payload jsonb;
 rejected boolean;
begin
  if has_table_privilege('anon','public.student_report_draft_archives','SELECT')
     or has_table_privilege('authenticated','public.student_report_draft_archives','SELECT')
     or has_table_privilege('service_role','public.student_report_draft_archives','UPDATE')
     or has_table_privilege('service_role','public.student_report_draft_archives','DELETE') then
    raise exception 'Draft archive table grants are not private/append-only';
  end if;
  insert into public.student_report_draft_archives
  (student_id,report_month,snapshot_hash,snapshot_data)
  values('20000000-0000-4000-8000-000000000033','2026-10-01',repeat('a',64),payload);
  if not exists(select 1 from public.student_report_draft_archives
    where student_id='20000000-0000-4000-8000-000000000033'
    and snapshot_data->>'issuable'='false') then
    raise exception 'Draft snapshot not stored';
  end if;

  -- 1: matching month but wrong student inside JSON
  test_payload:=jsonb_set(payload,'{student,id}','"20000000-0000-4000-8000-000000000034"');
  rejected:=false;
  begin
    insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data)
    values('20000000-0000-4000-8000-000000000033','2026-10-01',repeat('b',64),test_payload);
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'Mismatched student archive accepted'; end if;

  -- 2: correct student but wrong month in JSON
  test_payload:=jsonb_set(payload,'{month}','"2026-11"');
  rejected:=false;
  begin
    insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data)
    values('20000000-0000-4000-8000-000000000033','2026-10-01',repeat('c',64),test_payload);
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'Mismatched month archive accepted'; end if;

  -- 3: preview truncated; must not be archived
  test_payload:=jsonb_set(payload,'{activityTruncated}','true'::jsonb);
  rejected:=false;
  begin
    insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data)
    values('20000000-0000-4000-8000-000000000033','2026-10-01',repeat('d',64),test_payload);
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'Truncated preview accepted'; end if;

  -- 4: issued record is forbidden in draft table
  test_payload:=jsonb_set(payload,'{issuable}','true'::jsonb);
  rejected:=false;
  begin
    insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data)
    values('20000000-0000-4000-8000-000000000033','2026-10-01',repeat('e',64),test_payload);
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'Issuable report accepted as draft'; end if;

  -- 5: missing activity array is forbidden
  test_payload:=payload-'activities';
  rejected:=false;
  begin
    insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data)
    values('20000000-0000-4000-8000-000000000033','2026-10-01',repeat('f',64),test_payload);
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'Archive missing activity array was accepted'; end if;
end $$;
rollback;
