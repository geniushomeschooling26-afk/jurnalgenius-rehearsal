-- Synthetic credential verifier fixtures only; no real passwords.
begin;
insert into public.teachers(id,code,name) values('10000000-0000-4000-8000-000000000191','m144c-r1-t','Synthetic independent teacher');
insert into m143_teacher_private.accounts(login,teacher_id,password_hash,enabled) values
 ('m144c.changed','10000000-0000-4000-8000-000000000143','scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86),true),
 ('m144c.scope','10000000-0000-4000-8000-000000000191','scrypt-v1:16384:8:1:'||repeat('C',22)||':'||repeat('D',86),true);
insert into m143_teacher_private.assignments(teacher_id,student_id,subject_id,report_month,enabled) values
 ('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-01',true),
 ('10000000-0000-4000-8000-000000000191','20000000-0000-4000-8000-000000001433','30000000-0000-4000-8000-000000001433','2026-01-01',true);
set local role service_role;
do $seed$
begin
 if (public.m143_teacher_session('issue','m144c.changed','scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86),repeat('a',64))->>'issued')::boolean is distinct from true
 or (public.m143_teacher_session('issue','m144c.scope','scrypt-v1:16384:8:1:'||repeat('C',22)||':'||repeat('D',86),repeat('b',64))->>'issued')::boolean is distinct from true then raise exception 'M144C_R1_TEACHER_SEED';end if;
end;$seed$;
commit;
