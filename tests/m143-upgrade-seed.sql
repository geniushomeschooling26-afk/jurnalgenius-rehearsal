-- M-143A disposable upgrade data, OUTSIDE migration pack.
insert into public.teachers(id,code,name) values('10000000-0000-4000-8000-000000000143','m143-t','M143 Historical Teacher');
insert into public.students(id,code,name,level,category) values('20000000-0000-4000-8000-000000000143','M143-S','M143 Historical Student','SMA','SMA');
insert into public.counselor_reports(id,student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan,status)
 values('50000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','10000000-0000-4000-8000-000000000143','2026-01-01','Historical note','Historical plan','submitted');
insert into public.student_report_draft_archives(id,student_id,report_month,snapshot_hash,snapshot_data)
 values('60000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','2026-01-01',repeat('a',64),
 '{"reportType":"internal_preview","finalized":false,"issuable":false,"student":{"id":"20000000-0000-4000-8000-000000000143"},"month":"2026-01","activityTruncated":false,"activities":[],"journalEntryCounts":{}}');

insert into public.subjects(id,code,name) values('30000000-0000-4000-8000-000000001433','m143-historical-subject','M143 Historical Subject');
insert into public.students(id,code,name,level,category) values('20000000-0000-4000-8000-000000001433','M143-C2','Historical Student Two','SMA','SMA'),('20000000-0000-4000-8000-000000001434','M143-C3','Historical Student Three','SMA','SMA');
