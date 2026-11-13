begin read only;
do $check$
declare t text;r text;op text;f record;expected_owner text;expected_execute boolean;
begin
 foreach t in array array['control','workers','outbox'] loop
  if not exists(select 1 from pg_class where oid=to_regclass('m143_sheet_private.'||t) and relrowsecurity) then raise exception 'M143N_RLS %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,'m143_sheet_private.'||t,op) then raise exception 'M143N_RAW % % %',r,t,op;end if;
   end loop;
   if has_table_privilege(r,'m143_sheet_private.'||t,'DELETE') or has_table_privilege(r,'m143_sheet_private.'||t,'TRUNCATE') then raise exception 'M143N_DELETE % %',r,t;end if;
  end loop;
 end loop;
 if (select enabled from m143_sheet_private.control where singleton) is distinct from false or exists(select 1 from m143_sheet_private.workers) or exists(select 1 from m143_sheet_private.outbox) then raise exception 'M143N_NOT_EMPTY_CLOSED';end if;
 if (select count(*) from pg_trigger where tgname='m143_sheet_enqueue' and tgenabled='A')<>2 then raise exception 'M143N_TRIGGER';end if;
 if has_any_column_privilege('m143_sheet_worker_owner','public.journals','SELECT') or has_any_column_privilege('m143_sheet_worker_owner','public.journal_students','SELECT') or has_any_column_privilege('m143_sheet_worker_owner','public.journals','UPDATE') or has_any_column_privilege('m143_sheet_worker_owner','public.student_report_draft_archives','SELECT') or has_column_privilege('m143_sheet_worker_owner','m143_sheet_private.outbox','payload_text','UPDATE') or has_column_privilege('m143_sheet_worker_owner','m143_sheet_private.outbox','digest','UPDATE') or has_column_privilege('m143_sheet_worker_owner','m143_sheet_private.outbox','source_revision','UPDATE') or has_any_column_privilege('m143_sheet_enqueue_owner','m143_sheet_private.outbox','SELECT') or has_any_column_privilege('m143_sheet_enqueue_owner','m143_sheet_private.outbox','UPDATE') then raise exception 'M143N_OVERGRANT';end if;
 for f in select p.oid,p.proname,p.prosecdef,p.proconfig,o.rolname,o.rolcanlogin,o.rolsuper,o.rolinherit,o.rolbypassrls from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where n.nspname='m143_sheet_private' loop
  -- Exact identity (including arguments) and owner; no name-only or future overload exemption.
  case f.oid
   when 'm143_sheet_private.enqueue_journal()'::regprocedure then expected_owner:='m143_sheet_enqueue_owner';expected_execute:=false;
   when 'm143_sheet_private.worker_access(text,text,uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure then expected_owner:='m143_sheet_worker_owner';expected_execute:=true;
   when 'm143_sheet_private.reserve_destination(text,uuid,uuid,uuid,integer,text)'::regprocedure then expected_owner:='m143_sheet_worker_owner';expected_execute:=true;
   when 'm143_sheet_private.operator_health()'::regprocedure then expected_owner:='m143_sheet_health_owner';expected_execute:=true;
   else raise exception 'M143N_UNREVIEWED_FUNCTION %',f.oid::regprocedure;
  end case;
  if f.rolname<>expected_owner or not f.prosecdef or f.rolcanlogin or f.rolsuper or f.rolinherit or f.rolbypassrls or pg_has_role('service_role',f.rolname,'MEMBER') or has_schema_privilege(f.rolname,'m143_sheet_private','CREATE') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('service_role',f.oid,'EXECUTE') is distinct from expected_execute or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143N_OWNER %',f.proname;end if;
 end loop;
 if (select prosecdef from pg_proc where oid='public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text)'::regprocedure) or not has_function_privilege('service_role','public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text)','EXECUTE') or has_function_privilege('anon','public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text)','EXECUTE') or has_function_privilege('authenticated','public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text)','EXECUTE') then raise exception 'M143N_WRAPPER';end if;
end;$check$;
rollback;
\echo M-143E3B1 catalog PASS: private outbox, immutable payload ACL, restricted enqueue/worker, default closed and empty
