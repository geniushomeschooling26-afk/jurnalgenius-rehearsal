-- M-004 isolated PostgreSQL tests: synthetic student, transactional rollback.
begin;
insert into public.students(id,code,name,level,category)
values ('20000000-0000-4000-8000-000000000008','ACADEMICFIX8','Siswa Penguji Akademik','SD','SD');

do $$
declare v jsonb; v_id uuid:='20000000-0000-4000-8000-000000000008';
v_profile jsonb:=jsonb_build_object(
 'nis','FAKE-NIS-08','className','5','birthPlace','Kota Contoh',
 'birthDate','2014-05-12','program','Reguler','guardianName','Wali Fiktif',
 'guardianPhone','000000000','guardianAddress','Alamat Uji',
 'registeredOn','2026-07-01');
v_grades jsonb:=jsonb_build_object(
 'kerajinan','A','kesopanan','','kedisiplinan','B',
 'tanggungJawab',null,'toleransi','','komunikasi','C');
begin
 if has_table_privilege('anon','public.student_academic_profiles','SELECT')
    or has_table_privilege('authenticated','public.student_academic_profiles','SELECT')
    or has_table_privilege('anon','public.student_monthly_attitudes','SELECT')
    or has_table_privilege('authenticated','public.student_monthly_attitudes','SELECT')
    or has_function_privilege('anon','public.admin_save_student_academic_profile(uuid,integer,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.admin_save_monthly_attitudes(uuid,date,integer,jsonb)','EXECUTE')
 then raise exception 'Private student profile or attitude access exposed'; end if;

 v:=public.admin_save_student_academic_profile(v_id,0,v_profile);
 if v->>'success'<>'true' or (v->>'version')::integer<>1
 then raise exception 'Create profile failed: %',v; end if;
 v:=public.admin_save_student_academic_profile(v_id,0,v_profile);
 if v->>'code'<>'VERSION_CONFLICT' then raise exception 'Duplicate profile allowed: %',v; end if;
 v:=public.admin_save_student_academic_profile(v_id,1,v_profile);
 if v->>'success'<>'true' or (v->>'version')::integer<>2
 then raise exception 'Edit profile failed: %',v; end if;
 v:=public.admin_save_student_academic_profile(v_id,1,v_profile);
 if v->>'code'<>'VERSION_CONFLICT' then raise exception 'Stale profile accepted: %',v; end if;
 v:=public.admin_save_student_academic_profile(v_id,2,v_profile||jsonb_build_object('private','bad'));
 if v->>'code'<>'INVALID_INPUT' then raise exception 'Unlisted profile field accepted: %',v; end if;
 if not exists(select 1 from public.student_academic_profiles
   where student_id=v_id and guardian_name='Wali Fiktif' and version=2) then
   raise exception 'Profile content not saved'; end if;

 v:=public.admin_save_monthly_attitudes(v_id,'2026-10-01',0,v_grades);
 if v->>'success'<>'true' or (v->>'version')::integer<>1
 then raise exception 'Create attitudes failed: %',v; end if;
 if not exists(select 1 from public.student_monthly_attitudes
   where student_id=v_id and report_month='2026-10-01' and kerajinan='A'
   and kesopanan is null and tanggung_jawab is null and komunikasi='C') then
   raise exception 'Blank attitudes not preserved as NULL'; end if;
 v:=public.admin_save_monthly_attitudes(v_id,'2026-10-01',0,v_grades);
 if v->>'code'<>'VERSION_CONFLICT' then raise exception 'Duplicate month allowed: %',v; end if;
 v:=public.admin_save_monthly_attitudes(v_id,'2026-10-01',1,
   jsonb_set(v_grades,'{kerajinan}','"B"'::jsonb));
 if v->>'success'<>'true' or (v->>'version')::integer<>2
 then raise exception 'Update monthly attitudes failed: %',v; end if;
 v:=public.admin_save_monthly_attitudes(v_id,'2026-10-01',1,v_grades);
 if v->>'code'<>'VERSION_CONFLICT' then raise exception 'Stale attitude accepted: %',v; end if;
 v:=public.admin_save_monthly_attitudes(v_id,'2026-10-02',0,v_grades);
 if v->>'code'<>'INVALID_INPUT' then raise exception 'Invalid month allowed: %',v; end if;
 v:=public.admin_save_monthly_attitudes(v_id,'2026-11-01',0,
   jsonb_set(v_grades,'{kerajinan}','"Z"'::jsonb));
 if v->>'code'<>'INVALID_GRADE' then raise exception 'Invalid grade allowed: %',v; end if;
 if exists(select 1 from public.student_monthly_attitudes
   where student_id=v_id and report_month='2026-11-01') then
   raise exception 'Invalid grade persisted despite rejected RPC'; end if;
end $$;
rollback;
