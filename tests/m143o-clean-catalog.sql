begin read only;
do $check$
declare t text;r text;op text;
begin
 foreach t in array array['destination','reservations'] loop
  if not exists(select 1 from pg_class where oid=to_regclass('m143_sheet_private.'||t) and relrowsecurity) then raise exception 'M143O_RLS';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,'m143_sheet_private.'||t,op) then raise exception 'M143O_RAW % % %',r,t,op;end if;
   end loop;
   if has_table_privilege(r,'m143_sheet_private.'||t,'DELETE') or has_table_privilege(r,'m143_sheet_private.'||t,'TRUNCATE') then raise exception 'M143O_RAW_DELETE';end if;
  end loop;
 end loop;
 if exists(select 1 from m143_sheet_private.destination) or exists(select 1 from m143_sheet_private.reservations) then raise exception 'M143O_PREBOUND';end if;
 if has_column_privilege('m143_sheet_worker_owner','m143_sheet_private.destination','spreadsheet_id','UPDATE') or has_column_privilege('m143_sheet_worker_owner','m143_sheet_private.destination','sheet_id','UPDATE') or has_any_column_privilege('m143_sheet_worker_owner','m143_sheet_private.reservations','UPDATE') or has_table_privilege('m143_sheet_worker_owner','m143_sheet_private.reservations','DELETE') or has_any_column_privilege('m143_sheet_enqueue_owner','m143_sheet_private.destination','SELECT') then raise exception 'M143O_OVERGRANT';end if;
 if (select prosecdef from pg_proc where oid='public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text)'::regprocedure) or not has_function_privilege('service_role','public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text)','EXECUTE') or has_function_privilege('anon','public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text)','EXECUTE') or has_function_privilege('authenticated','public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text)','EXECUTE') then raise exception 'M143O_WRAPPER';end if;
end;$check$;
rollback;
\echo M-143E3B3 catalog PASS: no destination binding, private immutable reservation, restricted allocator
