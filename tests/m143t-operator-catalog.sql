-- Read-only catalog; lock-taking authorization runs in a separate transaction.
begin read only;
do $check$
declare r text; t text;
begin
 if exists(select 1 from m143_operator_private.grants) then raise exception 'M143T_PREGRANTED';end if;
 foreach t in array array['public.journals','public.journal_students','public.students','m143_sheet_private.outbox','m143_sheet_private.workers','m143_sheet_private.destination','m143_sheet_private.reservations'] loop
  if has_any_column_privilege('m143_operator_health_owner',t,'SELECT') or has_any_column_privilege('m143_operator_health_owner',t,'INSERT') or has_any_column_privilege('m143_operator_health_owner',t,'UPDATE') or has_table_privilege('m143_operator_health_owner',t,'DELETE') then raise exception 'M143T_RAW_OWNER %',t;end if;
 end loop;
 foreach t in array array['m143_operator_private.grants','public.m047_staff_sessions','m042_audit_prototype.staff_identities'] loop
  if has_any_column_privilege('m143_operator_health_owner',t,'INSERT') or has_table_privilege('m143_operator_health_owner',t,'DELETE') or has_table_privilege('m143_operator_health_owner',t,'TRUNCATE') then raise exception 'M143T_WRITE %',t;end if;
 end loop;
 if has_column_privilege('m143_operator_health_owner','m143_operator_private.grants','staff_id','UPDATE') or has_column_privilege('m143_operator_health_owner','public.m047_staff_sessions','staff_id','UPDATE') or has_column_privilege('m143_operator_health_owner','m042_audit_prototype.staff_identities','role','UPDATE') then raise exception 'M143T_LOCK_COLUMNS';end if;
 if (select count(*) from pg_policies where policyname in ('m143_operator_grant_lock','m143_operator_session_lock','m143_operator_staff_lock') and cmd='UPDATE' and with_check='false')<>3 then raise exception 'M143T_LOCK_POLICIES';end if;
 if not has_function_privilege('m143_operator_health_owner','m143_sheet_private.operator_health()','EXECUTE') or has_schema_privilege('m143_operator_health_owner','m143_operator_private','CREATE') then raise exception 'M143T_OWNER';end if;
end;$check$;
rollback;
begin read write;
set local role service_role;
do $deny$
begin
 if public.m143_operator_health(repeat('0',64),'health') is not null then raise exception 'M143T_DEFAULT';end if;
end;$deny$;
rollback;
\echo M-143E3C4B catalog PASS: no enrollment, no raw source access, lock-only authorization grants, default denial
