begin read only;
do $check$
declare j uuid;
begin
 select id into strict j from public.journals where session_key='m143o-slot-journal' and sheet_sync_revision=2 and material='Latest reserved projection';
 if (select count(*) from public.journal_students where journal_id=j)<>1 or (select count(*) from public.m104_journal_write_audits where journal_id=j)<>3 or (select count(*) from m143_sheet_private.outbox o join m143_sheet_private.reservations r on r.job_id=o.id where o.journal_id=j)<>3 then raise exception 'M143O_OBSERVER';end if;
 if not exists(select 1 from m143_sheet_private.outbox where journal_id=j and source_revision=0 and state='delivered' and attempts=2) or not exists(select 1 from m143_sheet_private.outbox where journal_id=j and source_revision=1 and state='leased' and receipt is null) or not exists(select 1 from m143_sheet_private.outbox where journal_id=j and source_revision=2 and state='delivered' and receipt=id) then raise exception 'M143O_DELIVERY';end if;
 if (select next_slot from m143_sheet_private.destination where singleton)<>(select count(*) from m143_sheet_private.reservations) then raise exception 'M143O_COUNTER';end if;
end;$check$;
rollback;
\echo M-143E3B3 observer PASS: three immutable reservations, exact latest journal and receipt, no slot leak
