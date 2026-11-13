-- Synthetic-only extension of the reviewed M143 upgrade seed. Never hosted.
insert into public.journals(id,session_key,teacher_id,subject_id,journal_date,material,sheet_sync_status,sheet_sync_revision)
 values('40000000-0000-4000-8000-000000000144','m144b2-synthetic-history','10000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-12','Synthetic recovery history','synced',2);
insert into public.journal_students(id,journal_id,student_id,attendance,score,academic_note,attitude_note)
 values('41000000-0000-4000-8000-000000000144','40000000-0000-4000-8000-000000000144','20000000-0000-4000-8000-000000000143','Hadir',87,'Synthetic academic history','Synthetic attitude history');
insert into public.counselor_report_events(id,report_id,actor_role,actor_teacher_id,action,report_version)
 values('51000000-0000-4000-8000-000000000144','50000000-0000-4000-8000-000000000143','counselor','10000000-0000-4000-8000-000000000143','submitted',1);
insert into public.student_academic_profiles(student_id,nis,class_name,program,guardian_name)
 values('20000000-0000-4000-8000-000000000143','SYNTHETIC-144','X','SMA','Synthetic guardian');
insert into public.student_monthly_attitudes(id,student_id,report_month,kerajinan,kesopanan,kedisiplinan,tanggung_jawab,toleransi,komunikasi)
 values('52000000-0000-4000-8000-000000000144','20000000-0000-4000-8000-000000000143','2026-01-01','A','B','A','B','A','B');
insert into public.api_rate_limits(rate_key,window_started_at,request_count)
 values('m144b2-synthetic','2026-01-12T00:00:00Z',3);
-- journal_audit_logs is populated by the real baseline trigger.
