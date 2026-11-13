begin read only;
do $check$
declare j uuid;rev bigint;
begin
 select id,sheet_sync_revision into strict j,rev from public.journals where session_key='m143n-http-outbox' and material='HTTP latest projection';
 if rev<>2 or (select count(*) from public.journal_students where journal_id=j)<>1 or (select count(*) from public.m104_journal_write_audits where journal_id=j)<>3 then raise exception 'M143N_HTTP_SOURCE';end if;
 if (select count(*) from m143_sheet_private.outbox where journal_id=j)<>3 or not exists(select 1 from m143_sheet_private.outbox where journal_id=j and source_revision=0 and state='delivered' and attempts=2 and receipt=id) or not exists(select 1 from m143_sheet_private.outbox where journal_id=j and source_revision=1 and state='leased' and receipt is null) or not exists(select 1 from m143_sheet_private.outbox where journal_id=j and source_revision=2 and state='delivered' and attempts=1 and receipt=id) then raise exception 'M143N_HTTP_JOBS';end if;
 if exists(select 1 from public.m047_staff_sessions where staff_id='47000000-0000-4000-8000-000000001447' and revoked_at is null) then raise exception 'M143N_HTTP_SESSION';end if;
end;$check$;
rollback;
\echo M-143E3B2 observer PASS: exact persisted source revision, three audit/outbox pairs, retry receipt, stale lease and latest receipt
