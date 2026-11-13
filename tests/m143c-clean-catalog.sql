-- M-143C1 clean catalog: no persistent test objects.
begin read only;
do $check$
declare t text;r text;op text;f record;
begin
 foreach t in array array['public.m101_academic_write_audits','public.m104_journal_write_audits','m136_maintenance_private.source_write_control'] loop
  if not exists(select 1 from pg_class where oid=to_regclass(t) and relrowsecurity) then raise exception 'M143C_RLS %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,op) then raise exception 'M143C_RAW_DML % % %',t,r,op;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M143C_RAW_DML % %',t,r;end if;
   if (r<>'service_role' or t not like '%audits') and has_any_column_privilege(r,t,'SELECT') then raise exception 'M143C_RAW_READ % %',t,r;end if;
  end loop;
 end loop;
 for f in select p.oid,p.proname,p.prosecdef,p.proconfig,n.nspname,o.rolname,o.rolcanlogin,o.rolsuper,o.rolbypassrls,o.rolinherit from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where n.nspname in ('m143_academic_private','m143_journal_private') loop
  if f.rolcanlogin or f.rolsuper or f.rolbypassrls or f.rolinherit or pg_has_role('service_role',f.rolname,'MEMBER') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143C_OWNER %',f.proname;end if;
  if f.prosecdef is distinct from (f.proname in ('m101_guarded_academic_write','m104_guarded_journal_write','academic_read','teacher_read','teacher_write')) or has_function_privilege('service_role',f.oid,'EXECUTE') is distinct from f.prosecdef then raise exception 'M143C_HELPER_BYPASS %',f.proname;end if;
 end loop;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('m143_academic_private','m143_journal_private'))<>10 then raise exception 'M143C_FUNCTION_COUNT';end if;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('m101_guarded_academic_write','m104_guarded_journal_write') and not p.prosecdef and has_function_privilege('service_role',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE'))<>2 then raise exception 'M143C_PUBLIC_WRAPPER';end if;
 if (select prosecdef from pg_proc where oid='public.record_journal_audit()'::regprocedure) then raise exception 'M143C_LEGACY_AUDIT_OWNER';end if;
 if has_any_column_privilege('m143_journal_owner','public.student_academic_profiles','INSERT') or has_any_column_privilege('m143_academic_owner','public.journals','UPDATE') or has_any_column_privilege('m143_journal_owner','public.student_report_draft_archives','INSERT') or has_any_column_privilege('m143_academic_owner','public.student_report_draft_archives','INSERT') or has_table_privilege('m143_journal_owner','public.journals','DELETE') then raise exception 'M143C_OWNER_OVERGRANT';end if;
 if (select count(*) from m136_maintenance_private.source_write_control where not writes_open)<>2 or (select count(*) from pg_trigger where tgname='m143c_source_write_barrier' and tgenabled='A')<>4 then raise exception 'M143C_BARRIER';end if;
end;$check$;
rollback;
\echo M-143C1 catalog PASS: private invoker helpers, guarded wrappers, restricted owners, closed source barriers
