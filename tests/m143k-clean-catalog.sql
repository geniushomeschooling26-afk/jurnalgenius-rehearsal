-- Disposable catalog proof before any test enrollment.
begin read only;
do $check$
declare t text;r text;op text;f record;
begin
 if (select enabled from m143_teacher_admin_private.control where singleton) is distinct from false or exists(select 1 from m143_teacher_admin_private.teacher_scopes) or exists(select 1 from m143_teacher_admin_private.subject_scopes) then raise exception 'M143TA_DEFAULT_OFF';end if;
 foreach t in array array['m143_teacher_admin_private.control','m143_teacher_admin_private.teacher_scopes','m143_teacher_admin_private.subject_scopes','public.m143_teacher_admin_audits'] loop
  if not exists(select 1 from pg_class where oid=to_regclass(t) and relrowsecurity) then raise exception 'M143TA_RLS %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,op) then raise exception 'M143TA_RAW % % %',t,r,op;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M143TA_RAW_DML % %',t,r;end if;
  end loop;
 end loop;
 if not exists(select 1 from pg_roles where rolname='m143_teacher_admin_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit)
 or pg_has_role('service_role','m143_teacher_admin_owner','MEMBER') or has_schema_privilege('m143_teacher_admin_owner','m143_teacher_admin_private','CREATE')
 or has_column_privilege('m143_teacher_admin_owner','m143_teacher_private.accounts','password_hash','SELECT')
 or has_any_column_privilege('m143_teacher_admin_owner','m143_teacher_private.sessions','SELECT')
 or has_any_column_privilege('m143_teacher_admin_owner','m143_teacher_private.sessions','UPDATE')
 or has_any_column_privilege('m143_teacher_admin_owner','public.journals','INSERT')
 or has_any_column_privilege('m143_teacher_admin_owner','public.m143_teacher_admin_audits','UPDATE') then raise exception 'M143TA_OWNER_BOUNDARY';end if;
 for f in select p.oid,p.prosecdef,p.proconfig,n.nspname,o.rolname from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where (n.nspname='public' and p.proname in ('m143_teacher_admin','m143_teacher_admin_navigation')) or (n.nspname='m143_teacher_admin_private' and p.proname in ('manage','navigation')) loop
  if f.prosecdef is distinct from (f.nspname='m143_teacher_admin_private') or (f.prosecdef and f.rolname<>'m143_teacher_admin_owner') or not has_function_privilege('service_role',f.oid,'EXECUTE') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143TA_FUNCTION_BOUNDARY';end if;
 end loop;
 if to_regprocedure('public.m143_teacher_admin(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text)') is null or to_regprocedure('public.m143_teacher_admin_navigation(text,text,uuid,uuid)') is null then raise exception 'M143TA_MISSING';end if;
end;$check$;
rollback;
\echo M-143E1 catalog PASS: default closed, separate scoped operator role, no raw credentials or audit access
