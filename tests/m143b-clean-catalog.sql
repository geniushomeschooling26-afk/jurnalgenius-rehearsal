-- M-143B clean catalog assertions, no persistent test objects.
begin read only;
do $check$
declare t text;r text;op text;f record;sig text;
begin
 foreach t in array array['public.m107_master_global_grants','public.m107_master_write_audits','public.m124_student_create_grants','public.m124_student_create_audits','public.m126_student_mutation_audits','m136_maintenance_private.student_write_control','m136_maintenance_private.master_write_control'] loop
  if not exists(select 1 from pg_class where oid=to_regclass(t) and relrowsecurity) then raise exception 'M143B_RLS %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,op) then raise exception 'M143B_RAW_DML % % %',t,r,op;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M143B_RAW_DML % %',t,r;end if;
   if (r<>'service_role' or t not like '%audits') and has_any_column_privilege(r,t,'SELECT') then raise exception 'M143B_RAW_READ % %',t,r;end if;
  end loop;
 end loop;
 foreach sig in array array['public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text)','public.m121_master_bootstrap_for_staff(text)','public.m116_master_list_for_staff(text,text)','public.m125_student_create_with_row(text,text,text,text,text,boolean,text)','public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text)','public.m128_scoped_student_read(text,uuid)','public.m129_scoped_student_list(text,uuid,integer)','public.m134_student_bootstrap_for_staff(text)'] loop
  if to_regprocedure(sig) is null or not has_function_privilege('service_role',sig,'EXECUTE') or has_function_privilege('anon',sig,'EXECUTE') or has_function_privilege('authenticated',sig,'EXECUTE') or (select prosecdef from pg_proc where oid=to_regprocedure(sig)) then raise exception 'M143B_RPC %',sig;end if;
 end loop;
 for f in select p.oid,p.proname,p.prosecdef,p.proconfig,n.nspname,o.rolname,o.rolcanlogin,o.rolsuper,o.rolbypassrls,o.rolinherit from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where n.nspname in ('m108_master_private','m124_student_private','m136_maintenance_private') loop
  if not f.prosecdef or f.rolcanlogin or f.rolsuper or f.rolbypassrls or f.rolinherit or pg_has_role('service_role',f.rolname,'MEMBER') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143B_OWNER %',f.proname;end if;
 end loop;
 if to_regprocedure('public.m112_resolve_staff_session(text)') is not null or to_regprocedure('public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text,integer)') is not null or to_regprocedure('public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)') is not null then raise exception 'M143B_OLD_CONTRACT';end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','m108_master_private','m124_student_private','m136_maintenance_private') and (coalesce(array_to_string(p.proargnames,','),'') like '%p_hold_%' or p.proname ~ '^m[0-9]+_test_' or p.proname in ('m108_owner_proof','m124_preinsert_lock_active','m128_gate_read_lock_active','m123_hold_master_list'))) then raise exception 'M143B_TEST_HELPER';end if;
 if (select writes_open from m136_maintenance_private.student_write_control where singleton) is distinct from false or (select writes_open from m136_maintenance_private.master_write_control where singleton) is distinct from false then raise exception 'M143B_OPEN_CONTROL';end if;
 if exists(select 1 from public.m107_master_global_grants) or exists(select 1 from public.m124_student_create_grants) then raise exception 'M143B_SEEDED_GRANT';end if;
 if (select count(*) from pg_trigger where (tgname='m136_student_write_barrier' or tgname='m143_master_write_barrier') and tgenabled='A')<>3 then raise exception 'M143B_TRIGGER';end if;
 if (select count(*) from pg_index i join pg_class c on c.oid=i.indexrelid where c.relname in ('m111_teacher_code_ci_uq','m111_teacher_name_ci_uq','m111_subject_code_ci_uq','m111_subject_name_ci_uq','m124_students_category_code_ci_uq') and i.indisunique and i.indisvalid)<>5 then raise exception 'M143B_UNIQUE_INDEX';end if;
 if has_any_column_privilege('m108_master_owner','public.students','UPDATE') or has_any_column_privilege('m124_student_owner','public.teachers','UPDATE') or has_any_column_privilege('m108_master_owner','public.student_report_draft_archives','INSERT') or has_any_column_privilege('m124_student_owner','public.student_report_draft_archives','INSERT') then raise exception 'M143B_OWNER_OVERGRANT';end if;
end;$check$;
rollback;
\echo M-143B catalog PASS: restricted owners, no holds, empty grants, closed barriers and uniqueness
