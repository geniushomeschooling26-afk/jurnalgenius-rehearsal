-- Staging-readiness join contract: isolate student and reporting month using core FKs.
-- All synthetic rows are rolled back.
begin;
insert into public.teachers(id,code,name) values
  ('10000000-0000-4000-8000-000000000091','M009-TEACHER','M009 Pengajar Uji');
insert into public.subjects(id,code,name) values
  ('11000000-0000-4000-8000-000000000091','M009-SUBJECT','M009 Matematika');
insert into public.students(id,code,name,level,category) values
  ('20000000-0000-4000-8000-000000000091','M009-S01','M009 Siswa A','SD','SD'),
  ('20000000-0000-4000-8000-000000000092','M009-S02','M009 Siswa B','SD','SD');
insert into public.journals(id,session_key,teacher_id,subject_id,journal_date,material)
values
  ('30000000-0000-4000-8000-000000000091','M009-2026-09-30','10000000-0000-4000-8000-000000000091','11000000-0000-4000-8000-000000000091','2026-09-30','September'),
  ('30000000-0000-4000-8000-000000000092','M009-2026-10-01','10000000-0000-4000-8000-000000000091','11000000-0000-4000-8000-000000000091','2026-10-01','Oktober Awal'),
  ('30000000-0000-4000-8000-000000000093','M009-2026-10-31','10000000-0000-4000-8000-000000000091','11000000-0000-4000-8000-000000000091','2026-10-31','Oktober Akhir'),
  ('30000000-0000-4000-8000-000000000094','M009-2026-11-01','10000000-0000-4000-8000-000000000091','11000000-0000-4000-8000-000000000091','2026-11-01','November');
insert into public.journal_students(journal_id,student_id,attendance,academic_note,attitude_note)
values
  ('30000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000091','Hadir','Uji','Uji'),
  ('30000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000091','Hadir','Uji','Uji'),
  ('30000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000092','Hadir','Uji','Uji'),
  ('30000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000091','Izin',null,null),
  ('30000000-0000-4000-8000-000000000094','20000000-0000-4000-8000-000000000091','Hadir','Uji','Uji');

do $$
declare v_total integer; v_present integer; v_izin integer;
begin
  if not exists(select 1 from pg_constraint
    where conrelid='public.journal_students'::regclass and contype='f'
      and confrelid='public.journals'::regclass) then
    raise exception 'FK journal_students -> journals missing'; end if;
  if not exists(select 1 from pg_constraint
    where conrelid='public.journals'::regclass and contype='f'
      and confrelid='public.teachers'::regclass) then
    raise exception 'FK journals -> teachers missing'; end if;
  if not exists(select 1 from pg_constraint
    where conrelid='public.journals'::regclass and contype='f'
      and confrelid='public.subjects'::regclass) then
    raise exception 'FK journals -> subjects missing'; end if;
  select count(*),count(*) filter(where js.attendance='Hadir'),
         count(*) filter(where js.attendance='Izin')
  into v_total,v_present,v_izin
  from public.journal_students js
  join public.journals j on j.id=js.journal_id
  join public.teachers t on t.id=j.teacher_id
  join public.subjects sub on sub.id=j.subject_id
  where js.student_id='20000000-0000-4000-8000-000000000091'
    and j.journal_date>='2026-10-01' and j.journal_date<'2026-11-01';
  if v_total<>2 or v_present<>1 or v_izin<>1 then
    raise exception 'Student/month join failed: %, hadir %, izin %',v_total,v_present,v_izin;
  end if;
end $$;
rollback;
