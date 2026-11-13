-- M-076: synthetic submitted counselor + nonempty learning activity.
-- CI/LOCAL DISPOSABLE PostgreSQL ONLY. No live student records or migrations.
-- All rows created here are removed by ROLLBACK.
begin;
insert into public.teachers(id,code,name)
values ('10000000-0000-4000-8000-000000000076','M076-T','Pengajar Fiktif M076'),
       ('10000000-0000-4000-8000-000000000077','M076-C','Konselor Fiktif M076');
insert into public.subjects(id,code,name)
values ('11000000-0000-4000-8000-000000000076','M076-M','Matematika Fiktif M076');
insert into public.students(id,code,name,level,category)
values ('20000000-0000-4000-8000-000000000076',
        'M076-S','Siswa Fiktif M076','SD','SD');
insert into public.student_academic_profiles
  (student_id,nis,class_name,birth_place,birth_date,program,guardian_name,
   guardian_phone,guardian_address,registered_on)
values
  ('20000000-0000-4000-8000-000000000076','NIS-M076','Kelas 4',
   'Bandung','2016-04-12','Program M076','Wali Fiktif',
   '0000','Alamat fiktif','2026-02-01');
insert into public.student_monthly_attitudes
  (student_id,report_month,kerajinan,kesopanan,kedisiplinan,tanggung_jawab,
   toleransi,komunikasi)
values
  ('20000000-0000-4000-8000-000000000076','2026-03-01',
   'A','B','C','D','A','B');
insert into public.counselor_reports
  (id,student_id,counselor_teacher_id,report_month,behavior_description,
   follow_up_plan,status)
values
  ('50000000-0000-4000-8000-000000000076',
   '20000000-0000-4000-8000-000000000076',
   '10000000-0000-4000-8000-000000000077',
   '2026-03-01','Observasi fiktif M076','Tindak lanjut fiktif M076',
   'submitted');
insert into public.journals
  (id,session_key,teacher_id,subject_id,journal_date,material)
values
  ('30000000-0000-4000-8000-000000000076','M076-JOURNAL-1',
   '10000000-0000-4000-8000-000000000076',
   '11000000-0000-4000-8000-000000000076',
   '2026-03-15','Pecahan fiktif M076');
insert into public.journal_students
  (id,journal_id,student_id,attendance,attendance_note,score,
   academic_note,attitude_note)
values
  ('40000000-0000-4000-8000-000000000076',
   '30000000-0000-4000-8000-000000000076',
   '20000000-0000-4000-8000-000000000076',
   'Hadir','Hadir tepat waktu',88.5,'Berlatih pecahan','Berpartisipasi');

set local role service_role;
do $m076$
declare
  v_student uuid := '20000000-0000-4000-8000-000000000076';
  v_hash text := repeat('f',64); -- format-only; no cryptographic claim
  v_snapshot jsonb;
  v_result jsonb;
  v_first_id text;
  v_count bigint;
begin
  v_snapshot := jsonb_build_object(
    'reportType','internal_preview','finalized',false,'issuable',false,
    'student',jsonb_build_object(
      'id',v_student,'code','M076-S','name','Siswa Fiktif M076',
      'level','SD','category','SD','isActive',true),
    'month','2026-03',
    'profile',jsonb_build_object(
      'studentId',v_student,'version',1,
      'nis','NIS-M076','className','Kelas 4','birthPlace','Bandung',
      'birthDate','2016-04-12','program','Program M076',
      'guardianName','Wali Fiktif','guardianPhone','0000',
      'guardianAddress','Alamat fiktif','registeredOn','2026-02-01',
      'updatedAt',null),
    'attitudes',jsonb_build_object(
      'studentId',v_student,'month','2026-03','version',1,
      'scaleVersion','draft-abcd-v1',
      'kerajinan','A','kesopanan','B','kedisiplinan','C',
      'tanggungJawab','D','toleransi','A','komunikasi','B',
      'updatedAt',null),
    'counselor',jsonb_build_object(
      'id','50000000-0000-4000-8000-000000000076',
      'behaviorDescription','Observasi fiktif M076',
      'followUpPlan','Tindak lanjut fiktif M076',
      'status','submitted','version',1,'verifiedAt',null),
    'activities',jsonb_build_array(jsonb_build_object(
      'journalId','30000000-0000-4000-8000-000000000076',
      'date','2026-03-15','session',null,
      'subject','Matematika Fiktif M076','teacher','Pengajar Fiktif M076',
      'material','Pecahan fiktif M076',
      'attendance','Hadir','attendanceNote','Hadir tepat waktu',
      'score',88.5,'academicNote','Berlatih pecahan',
      'attitudeNote','Berpartisipasi')),
    'activityTruncated',false,
    'journalEntryCount',1,
    'journalEntryCounts',jsonb_build_object(
      'Hadir',1,'Sakit',0,'Izin',0,'Alpa',0),
    'missing','[]'::jsonb,
    'warnings',jsonb_build_array('M076 internal draft only'));

  -- Submitted counselor is included immediately, without verified status.
  v_result := public.m058_multisource_archive_candidate(
    v_student,'2026-03-01',v_hash,v_snapshot);
  if v_result->>'success' is distinct from 'true'
    or v_result->>'status' is distinct from 'created'
  then raise exception 'M076_SUBMITTED_COUNSELOR_ARCHIVE_FAILED: %',v_result;end if;
  v_first_id := v_result->>'id';
  if v_first_id is null
  then raise exception 'M076_NO_CREATED_ARCHIVE_ID';end if;

  v_result := public.m058_multisource_archive_candidate(
    v_student,'2026-03-01',v_hash,v_snapshot);
  if v_result->>'success' is distinct from 'true'
    or v_result->>'status' is distinct from 'reused'
    or v_result->>'id' is distinct from v_first_id
  then raise exception 'M076_SUBMITTED_ARCHIVE_REUSE_FAILED: %',v_result;end if;

  -- Counselor record changed AFTER archive: old snapshot must be rejected.
  update public.counselor_reports
  set behavior_description='Observasi diubah M076',version=2
  where student_id=v_student and report_month='2026-03-01';
  v_result := public.m058_multisource_archive_candidate(
    v_student,'2026-03-01',repeat('a',64),v_snapshot);
  if v_result->>'code' is distinct from 'COUNSELOR_CHANGED'
  then raise exception 'M076_STALE_COUNSELOR_ACCEPTED: %',v_result;end if;

  -- Restore counselor, mutate journal's visible material.
  update public.counselor_reports
  set behavior_description='Observasi fiktif M076',version=1
  where student_id=v_student and report_month='2026-03-01';
  update public.journals
  set material='Materi berubah M076'
  where session_key='M076-JOURNAL-1';
  v_result := public.m058_multisource_archive_candidate(
    v_student,'2026-03-01',repeat('b',64),v_snapshot);
  if v_result->>'code' is distinct from 'JOURNALS_CHANGED'
  then raise exception 'M076_STALE_JOURNAL_ACCEPTED: %',v_result;end if;

  -- Restore journal, mutate a tracked profile field.
  update public.journals
  set material='Pecahan fiktif M076'
  where session_key='M076-JOURNAL-1';
  update public.student_academic_profiles
  set nis='NIS-CHANGED-M076'
  where student_id=v_student;
  v_result := public.m058_multisource_archive_candidate(
    v_student,'2026-03-01',repeat('c',64),v_snapshot);
  if v_result->>'code' is distinct from 'PROFILE_CHANGED'
  then raise exception 'M076_STALE_PROFILE_ACCEPTED: %',v_result;end if;

  -- Restore profile, mutate one monthly attitude.
  update public.student_academic_profiles
  set nis='NIS-M076'
  where student_id=v_student;
  update public.student_monthly_attitudes
  set kerajinan='B'
  where student_id=v_student and report_month='2026-03-01';
  v_result := public.m058_multisource_archive_candidate(
    v_student,'2026-03-01',repeat('d',64),v_snapshot);
  if v_result->>'code' is distinct from 'ATTITUDES_CHANGED'
  then raise exception 'M076_STALE_ATTITUDES_ACCEPTED: %',v_result;end if;

  select count(*) into v_count
  from public.student_report_draft_archives
  where student_id=v_student and report_month='2026-03-01'
    and snapshot_hash=v_hash and snapshot_data=v_snapshot
    and status='draft';
  if v_count <> 1
  then raise exception 'M076_UNEXPECTED_ARCHIVE_COUNT: %',v_count;end if;

  raise notice 'M076 submitted counselor + journal and stale-source checks passed; ROLLBACK follows';
end;
$m076$;
reset role;
rollback;
