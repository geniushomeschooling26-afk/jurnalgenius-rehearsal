-- Disposable catalog only.
begin read only;
do $check$
declare t text;r text;op text;f record;
begin
 foreach t in array array['m143_teacher_private.accounts','m143_teacher_private.sessions','m143_teacher_private.assignments','public.m143_teacher_journal_audits'] loop
  if not exists(select 1 from pg_class where oid=to_regclass(t) and relrowsecurity) then raise exception 'M143D2_RLS %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,op) then raise exception 'M143D2_RAW % % %',t,r,op;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M143D2_RAW_DML % %',t,r;end if;
  end loop;
 end loop;
 if exists(select 1 from m143_teacher_private.accounts) or exists(select 1 from m143_teacher_private.sessions) or exists(select 1 from m143_teacher_private.assignments) then raise exception 'M143D2_ENROLLMENT';end if;
 for f in select p.oid,p.proname,p.prosecdef,p.proconfig,o.rolname,o.rolcanlogin,o.rolsuper,o.rolbypassrls,o.rolinherit from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where n.nspname='m143_teacher_private' or (n.nspname='m143_journal_private' and p.proname in ('teacher_read','teacher_write')) loop
  if not f.prosecdef or f.rolname not in ('m143_teacher_session_owner','m143_journal_owner') or f.rolcanlogin or f.rolsuper or f.rolbypassrls or f.rolinherit or pg_has_role('service_role',f.rolname,'MEMBER') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143D2_OWNER %',f.proname;end if;
  if has_function_privilege('service_role',f.oid,'EXECUTE') is distinct from (f.proname<>'account_revocation') then raise exception 'M143D2_HELPER %',f.proname;end if;
 end loop;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('m143_teacher_session','m143_teacher_write','m143_teacher_read') and not p.prosecdef and has_function_privilege('service_role',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE'))<>3 then raise exception 'M143D2_WRAPPER';end if;
 if has_any_column_privilege('m143_teacher_session_owner','public.journals','INSERT') or has_any_column_privilege('m143_teacher_session_owner','m143_teacher_private.assignments','UPDATE') or has_any_column_privilege('m143_journal_owner','m143_teacher_private.accounts','SELECT') or has_any_column_privilege('m143_journal_owner','public.m143_teacher_journal_audits','UPDATE') then raise exception 'M143D2_OVERGRANT';end if;
end;$check$;
rollback;
\echo M-143D2A catalog PASS: separate teacher credentials, private assignments, restricted journal owner and immutable audit
