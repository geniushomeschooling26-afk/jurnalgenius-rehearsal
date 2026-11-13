begin read only;
do $check$
declare r text; t text; op text;
begin
 if not exists(select 1 from pg_roles where rolname='m143_delivery_status_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolinherit) then raise exception 'M143Q_OWNER';end if;
 if pg_has_role('service_role','m143_delivery_status_owner','MEMBER') or has_schema_privilege('m143_delivery_status_owner','m143_delivery_private','CREATE') or has_schema_privilege('anon','m143_delivery_private','USAGE') or has_schema_privilege('authenticated','m143_delivery_private','USAGE') then raise exception 'M143Q_SCHEMA';end if;
 if (select prosecdef from pg_proc where oid='public.m143_teacher_delivery_status(text,uuid)'::regprocedure) or not (select prosecdef and proowner='m143_delivery_status_owner'::regrole and exists(select 1 from unnest(proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') from pg_proc where oid='m143_delivery_private.teacher_status(text,uuid)'::regprocedure) then raise exception 'M143Q_FUNCTION';end if;
 foreach r in array array['anon','authenticated'] loop
  if has_function_privilege(r,'public.m143_teacher_delivery_status(text,uuid)','EXECUTE') or has_function_privilege(r,'m143_delivery_private.teacher_status(text,uuid)','EXECUTE') then raise exception 'M143Q_BROWSER';end if;
 end loop;
 if not has_function_privilege('service_role','public.m143_teacher_delivery_status(text,uuid)','EXECUTE') or not has_function_privilege('service_role','m143_delivery_private.teacher_status(text,uuid)','EXECUTE') then raise exception 'M143Q_GRANT';end if;
 foreach t in array array['public.teachers','public.journals','m143_sheet_private.outbox','m143_teacher_private.sessions','public.m082_master_epoch'] loop
  foreach op in array array['INSERT','REFERENCES'] loop
   if has_any_column_privilege('m143_delivery_status_owner',t,op) then raise exception 'M143Q_WRITE % %',t,op;end if;
  end loop;
  if has_table_privilege('m143_delivery_status_owner',t,'DELETE') or has_table_privilege('m143_delivery_status_owner',t,'TRUNCATE') or (t not in ('m143_teacher_private.sessions','public.m082_master_epoch') and has_any_column_privilege('m143_delivery_status_owner',t,'UPDATE')) then raise exception 'M143Q_WRITE %',t;end if;
 end loop;
 if (select count(*) from pg_policies where policyname in ('m143_delivery_session_lock','m143_delivery_epoch_lock') and cmd='UPDATE' and with_check='false')<>2 or has_column_privilege('m143_delivery_status_owner','m143_teacher_private.sessions','teacher_id','UPDATE') or has_column_privilege('m143_delivery_status_owner','public.m082_master_epoch','id','UPDATE') then raise exception 'M143Q_LOCK';end if;
 if has_any_column_privilege('m143_delivery_status_owner','public.journal_students','SELECT') or has_any_column_privilege('m143_delivery_status_owner','public.students','SELECT') or has_any_column_privilege('m143_delivery_status_owner','m143_teacher_private.accounts','SELECT') or has_column_privilege('m143_delivery_status_owner','m143_sheet_private.outbox','payload_text','SELECT') or has_column_privilege('m143_delivery_status_owner','m143_sheet_private.outbox','digest','SELECT') or has_column_privilege('m143_delivery_status_owner','m143_sheet_private.outbox','lease_token','SELECT') or has_column_privilege('m143_delivery_status_owner','public.journals','material','SELECT') then raise exception 'M143Q_SECRET';end if;
end;$check$;
rollback;
-- ACL/catalog checks remain read-only. The real RPC deliberately takes FOR SHARE
-- locks even on a denied session, which PostgreSQL forbids in READ ONLY transactions.
-- Test the service-role invocation in a separate rollback-only, read-write transaction.
begin read write;
set local role service_role;
do $deny$
begin
 if public.m143_teacher_delivery_status(repeat('0',64),gen_random_uuid()) is not null then raise exception 'M143Q_DEFAULT';end if;
end;$deny$;
rollback;
\echo M-143E3C2 catalog PASS: exact owner, private ACL, lock-only privileges, no student or payload reads
