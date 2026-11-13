-- M-143C2 catalog proof only; no persistent test objects.
begin read only;
do $check$
declare r text;f record;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_any_column_privilege(r,'public.student_report_draft_archives','SELECT') or has_any_column_privilege(r,'public.student_report_draft_archives','INSERT') or has_any_column_privilege(r,'public.student_report_draft_archives','UPDATE') or has_table_privilege(r,'public.student_report_draft_archives','DELETE') or has_table_privilege(r,'public.student_report_draft_archives','TRUNCATE') then raise exception 'M143_ARCHIVE_RAW_ACCESS %',r;end if;
 end loop;
 if has_any_column_privilege('m143_archive_owner','public.students','UPDATE') or has_any_column_privilege('m143_archive_owner','public.journals','INSERT') or has_any_column_privilege('m143_archive_owner','public.counselor_reports','UPDATE') or has_any_column_privilege('m143_archive_owner','public.student_report_draft_archives','UPDATE') or has_table_privilege('m143_archive_owner','public.student_report_draft_archives','DELETE') or has_any_column_privilege('m143_archive_owner','m042_audit_prototype.academic_action_events','UPDATE') then raise exception 'M143_ARCHIVE_OWNER_OVERGRANT';end if;
 for f in select p.oid,p.proname,p.prosecdef,p.proconfig,o.rolname,o.rolcanlogin,o.rolsuper,o.rolbypassrls,o.rolinherit from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where n.nspname='m143_archive_private' loop
  if f.rolname<>'m143_archive_owner' or f.rolcanlogin or f.rolsuper or f.rolbypassrls or f.rolinherit or pg_has_role('service_role',f.rolname,'MEMBER') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143_ARCHIVE_OWNER %',f.proname;end if;
  if f.prosecdef is distinct from (f.proname='archive_access') or has_function_privilege('service_role',f.oid,'EXECUTE') is distinct from f.prosecdef then raise exception 'M143_ARCHIVE_HELPER_BYPASS %',f.proname;end if;
 end loop;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='m143_archive_private')<>3 then raise exception 'M143_ARCHIVE_HELPER_COUNT';end if;
 if (select prosecdef from pg_proc where oid='public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text)'::regprocedure) or not has_function_privilege('service_role','public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text)','EXECUTE') or has_function_privilege('anon','public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text)','EXECUTE') or has_function_privilege('authenticated','public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text)','EXECUTE') then raise exception 'M143_ARCHIVE_WRAPPER';end if;
 if (select writes_open from m136_maintenance_private.archive_write_control where singleton) is distinct from false or not exists(select 1 from pg_trigger where tgname='m143_archive_immutable' and tgenabled='A') then raise exception 'M143_ARCHIVE_BARRIER';end if;
 if exists(select 1 from public.student_report_draft_archives where digest_scheme<>'legacy-node-v1') then raise exception 'M143_ARCHIVE_HISTORY_REWRITE';end if;
end;$check$;
rollback;
\echo M-143C2 catalog PASS: archive raw access closed, limited owner, versioned digest and immutable barrier
