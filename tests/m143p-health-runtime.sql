-- Disposable-only assertions; all synthetic fault mutations rolled back.
begin;
do $check$
declare h jsonb; j uuid; old_rev integer;
begin
 select id,sheet_sync_revision into strict j,old_rev from public.journals where session_key='m143o-slot-journal';
 h:=public.m143_sheet_operator_health();
 if (h->>'sourceJournals')::bigint<>(select count(*) from public.journals) or (h->>'deliveredCurrent')::bigint<>(select count(*) from public.journals x join m143_sheet_private.outbox o on o.journal_id=x.id and o.source_revision=x.sheet_sync_revision where o.state='delivered') or (h->>'supersededJobs')::bigint<>(select count(*) from m143_sheet_private.outbox o join public.journals x on x.id=o.journal_id where o.source_revision<x.sheet_sync_revision) or (h->>'usedSlots')::integer<>(select next_slot from m143_sheet_private.destination where singleton) then raise exception 'M143P_COUNTS %',h;end if;
 if (h->>'sourceJournals')::bigint <> (h->>'missingCurrentJobs')::bigint+(h->>'pendingCurrent')::bigint+(h->>'retryCurrent')::bigint+(h->>'leasedCurrent')::bigint+(h->>'deliveredCurrent')::bigint then raise exception 'M143P_PARTITION';end if;
 -- Latest source revision must not be inferred from an older delivered job.
 update m143_sheet_private.outbox set state='retry',receipt=null,delivered_at=null,next_attempt_at=clock_timestamp()-interval '1 second',last_error='TRANSPORT_UNKNOWN' where journal_id=j and source_revision=old_rev;
 if (public.m143_sheet_operator_health()->>'retryCurrent')::bigint<>(h->>'retryCurrent')::bigint+1 or (public.m143_sheet_operator_health()->>'deliveredCurrent')::bigint<>(h->>'deliveredCurrent')::bigint-1 then raise exception 'M143P_STALE_ACK';end if;
 update m143_sheet_private.control set enabled=false where singleton;
 if public.m143_sheet_operator_health()->>'status'<>'disabled' then raise exception 'M143P_CLOSED';end if;
 update m143_sheet_private.destination set next_slot=500 where singleton;
 if public.m143_sheet_operator_health()->>'status'<>'inconsistent' then raise exception 'M143P_ALLOCATOR_DRIFT';end if;
end;$check$;
rollback;
\echo M-143E3C1 runtime PASS: source revision partition, stale delivery, closed control and allocator drift
