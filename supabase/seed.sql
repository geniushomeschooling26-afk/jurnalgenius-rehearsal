-- Jurnal Genius LOCAL ONLY seed. All identities and journal content are dummy.

insert into public.teachers (id, code, name, is_active) values
  ('10000000-0000-4000-8000-000000000001', 'kak-demo', 'Kak Demo', true),
  ('10000000-0000-4000-8000-000000000002', 'kak-uji', 'Kak Uji', true);

insert into public.subjects (id, code, name, is_active) values
  ('20000000-0000-4000-8000-000000000001', 'matematika', 'Matematika', true),
  ('20000000-0000-4000-8000-000000000002', 'sosiologi', 'Sosiologi', true),
  ('20000000-0000-4000-8000-000000000003', 'biologi', 'Biologi', true),
  ('20000000-0000-4000-8000-000000000004', 'bahasa-indonesia', 'Bahasa Indonesia', true);

insert into public.students
  (id, code, name, level, category, display_all, is_active) values
  ('30000000-0000-4000-8000-000000000001', 'SD901', 'Siswa Demo A', 'SD', 'SD', true, true),
  ('30000000-0000-4000-8000-000000000002', 'SMP901', 'Siswa Demo B', 'SMP', 'SMP', true, true),
  ('30000000-0000-4000-8000-000000000003', 'SMP902', 'Siswa Demo C', 'SMP', 'SMP', true, true),
  ('30000000-0000-4000-8000-000000000004', 'SMA901', 'Siswa Demo D', 'SMA', 'SMA', true, true),
  ('30000000-0000-4000-8000-000000000005', 'SMA902', 'Siswa Demo E', 'SMA', 'Independent', true, true),
  ('30000000-0000-4000-8000-000000000006', 'SD902', 'Siswa Demo F', 'SD', 'Independent', true, true);

insert into public.journals
  (id, session_key, teacher_id, subject_id, journal_date, material,
   sheet_sync_status, sheet_synced_at, sheet_sync_error, created_at, updated_at) values
  ('40000000-0000-4000-8000-000000000001', 'dev-2026-08-demo-01', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '2026-08-03', 'Materi demo sesi 1', 'synced', now(), null, '2026-08-03 03:00+00', '2026-08-03 03:00+00'),
  ('40000000-0000-4000-8000-000000000002', 'dev-2026-08-demo-02', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '2026-08-06', 'Materi demo sesi 2', 'synced', now(), null, '2026-08-06 03:00+00', '2026-08-06 03:00+00'),
  ('40000000-0000-4000-8000-000000000003', 'dev-2026-08-demo-03', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', '2026-08-10', 'Materi demo sesi 3', 'pending', null, null, '2026-08-10 03:00+00', '2026-08-10 03:00+00'),
  ('40000000-0000-4000-8000-000000000004', 'dev-2026-08-uji-01', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '2026-08-05', 'Materi uji sesi 1', 'synced', now(), null, '2026-08-05 03:00+00', '2026-08-05 03:00+00'),
  ('40000000-0000-4000-8000-000000000005', 'dev-2026-08-uji-02', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '2026-08-09', 'Materi uji sesi 2', 'synced', now(), null, '2026-08-09 03:00+00', '2026-08-09 03:00+00'),
  ('40000000-0000-4000-8000-000000000006', 'dev-2026-07-demo-01', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '2026-07-12', 'Materi demo bulan Juli', 'synced', now(), null, '2026-07-12 03:00+00', '2026-07-12 03:00+00');

insert into public.journal_students
  (journal_id, student_id, attendance, attendance_note, score, academic_note, attitude_note) values
  ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','Hadir',null,85,'Memahami materi demo.','Aktif mengikuti sesi.'),
  ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003','Sakit','Demam',null,null,null),
  ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000004','Hadir',null,null,'Mampu mengikuti materi.','Fokus saat belajar.'),
  ('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001','Hadir',null,90,'Hasil latihan baik.','Aktif bertanya.'),
  ('40000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000005','Hadir',null,78,'Memahami konsep dasar.','Cukup fokus.'),
  ('40000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000006','Izin','Keperluan keluarga',null,null,null),
  ('40000000-0000-4000-8000-000000000006','30000000-0000-4000-8000-000000000002','Hadir',null,82,'Menyelesaikan tugas.','Kooperatif selama sesi.');
