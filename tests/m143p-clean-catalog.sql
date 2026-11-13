begin read only;
do $check$
declare r text; t text; op text; h jsonb;
begin
 if not exists(select 1 from pg_roles where rolname='m143_sheet_health_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolinherit) then raise exception 'M143P_OWNER';end if;
 if (select prosecdef from pg_proc where oid='public.m143_sheet_operator_health()'::regprocedure) or not (select prosecdef from pg_proc where oid='m143_sheet_private.operator_health()'::regprocedure and proowner='m143_sheet_health_owner'::regrole) then raise exception 'M143P_FUNCTION';end if;
 foreach r in array array['anon','authenticated'] loop
  if has_function_privilege(r,'public.m143_sheet_operator_health()','EXECUTE') or has_function_privilege(r,'m143_sheet_private.operator_health()','EXECUTE') then raise exception 'M143P_BROWSER';end if;
 end loop;
 if not has_function_privilege('service_role','public.m143_sheet_operator_health()','EXECUTE') or has_schema_privilege('m143_sheet_health_owner','m143_sheet_private','CREATE') then raise exception 'M143P_GRANT';end if;
 foreach t in array array['m143_sheet_private.control','m143_sheet_private.workers','m143_sheet_private.outbox','m143_sheet_private.destination','m143_sheet_private.reservations','public.journals'] loop
  foreach op in array array['INSERT','UPDATE','REFERENCES'] loop
   if has_any_column_privilege('m143_sheet_health_owner',t,op) then raise exception 'M143P_WRITE % %',t,op;end if;
  end loop;
  if has_table_privilege('m143_sheet_health_owner',t,'DELETE') or has_table_privilege('m143_sheet_health_owner',t,'TRUNCATE') then raise exception 'M143P_WRITE %',t;end if;
 end loop;
 if has_column_privilege('m143_sheet_health_owner','m143_sheet_private.outbox','payload_text','SELECT') or has_column_privilege('m143_sheet_health_owner','m143_sheet_private.outbox','digest','SELECT') or has_column_privilege('m143_sheet_health_owner','m143_sheet_private.outbox','lease_token','SELECT') or has_column_privilege('m143_sheet_health_owner','m143_sheet_private.workers','digest','SELECT') or has_column_privilege('m143_sheet_health_owner','m143_sheet_private.destination','spreadsheet_id','SELECT') or has_column_privilege('m143_sheet_health_owner','public.journals','material','SELECT') then raise exception 'M143P_SECRET';end if;
 h:=public.m143_sheet_operator_health();
 if h->>'status'<>'disabled' or h->>'destinationConfigured'<>'false' or h->>'activeWorkers'<>'0' or h->>'missingCurrentJobs'<>h->>'sourceJournals' then raise exception 'M143P_DEFAULT %',h;end if;
end;$check$;
rollback;
\echo M-143E3C1 catalog PASS: default closed, aggregate only, no credentials or writes
