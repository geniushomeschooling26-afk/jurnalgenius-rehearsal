begin read only;
do $check$
declare t text;r text;
begin
 foreach t in array array['students','teachers','subjects','journals','journal_students','journal_audit_logs','counselor_reports','counselor_report_events'] loop
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_any_column_privilege(r,'public.'||t,'SELECT') then raise exception 'M143E3_RAW_READ % %',r,t;end if;
  end loop;
 end loop;
 if not exists(select 1 from pg_roles where rolname='m143_recap_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit)
 or pg_has_role('service_role','m143_recap_owner','MEMBER') or has_schema_privilege('m143_recap_owner','m143_recap_private','CREATE')
 or has_any_column_privilege('m143_recap_owner','public.journals','UPDATE') or has_any_column_privilege('m143_recap_owner','public.journals','INSERT') or has_any_column_privilege('m143_recap_owner','public.journal_students','UPDATE') or has_any_column_privilege('m143_recap_owner','public.counselor_reports','SELECT') or has_any_column_privilege('m143_recap_owner','public.student_report_draft_archives','SELECT') then raise exception 'M143E3_OWNER';end if;
 if (select prosecdef from pg_proc where oid='public.m143_student_recap(text,uuid,date,uuid,bigint,bigint)'::regprocedure) or not (select prosecdef from pg_proc where oid='m143_recap_private.read_student(text,uuid,date,uuid,bigint,bigint)'::regprocedure) then raise exception 'M143E3_WRAPPER';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_function_privilege(r,'public.m143_student_recap(text,uuid,date,uuid,bigint,bigint)','EXECUTE') is distinct from (r='service_role') or has_function_privilege(r,'m143_recap_private.read_student(text,uuid,date,uuid,bigint,bigint)','EXECUTE') is distinct from (r='service_role') then raise exception 'M143E3_RPC %',r;end if;
 end loop;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where (n.nspname='m108_master_private' and p.proname='m113_master_write_with_row' and o.rolname='m108_master_owner' or n.nspname='m124_student_private' and p.proname='m125_student_create_with_row' and o.rolname='m124_student_owner') and p.prosecdef and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE'))<>2 then raise exception 'M143E3_RETURNED_ROW_OWNER';end if;
end;$check$;
rollback;
\echo M-143E3A catalog PASS: 8 raw source reads denied, restricted owner and service-only recap
