-- M-143E3C1: read-only aggregate operator health. No browser endpoint, hosted activation or payload access.
create role m143_sheet_health_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage,create on schema m143_sheet_private to m143_sheet_health_owner;
grant usage on schema public to m143_sheet_health_owner;
grant select(singleton,enabled) on m143_sheet_private.control to m143_sheet_health_owner;
grant select(enabled,expires_at) on m143_sheet_private.workers to m143_sheet_health_owner;
grant select(journal_id,source_revision,state,next_attempt_at,lease_until,created_at) on m143_sheet_private.outbox to m143_sheet_health_owner;
grant select(singleton,next_slot) on m143_sheet_private.destination to m143_sheet_health_owner;
grant select(slot) on m143_sheet_private.reservations to m143_sheet_health_owner;
grant select(id,sheet_sync_revision) on public.journals to m143_sheet_health_owner;
create policy m143_health_control on m143_sheet_private.control for select to m143_sheet_health_owner using(true);
create policy m143_health_workers on m143_sheet_private.workers for select to m143_sheet_health_owner using(true);
create policy m143_health_jobs on m143_sheet_private.outbox for select to m143_sheet_health_owner using(true);
create policy m143_health_destination on m143_sheet_private.destination for select to m143_sheet_health_owner using(true);
create policy m143_health_reservations on m143_sheet_private.reservations for select to m143_sheet_health_owner using(true);
create policy m143_health_journals on public.journals for select to m143_sheet_health_owner using(true);
set local role m143_sheet_health_owner;
create function m143_sheet_private.operator_health()
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $fn$
 with source_status as (
  select j.id,o.state,o.next_attempt_at,o.lease_until,o.created_at
  from public.journals j left join m143_sheet_private.outbox o
   on o.journal_id=j.id and o.source_revision=j.sheet_sync_revision
 ), counts as (
  select count(*) as journals,
   count(*) filter(where state is null) as missing,
   count(*) filter(where state='pending') as pending,
   count(*) filter(where state='retry') as retry,
   count(*) filter(where state='leased') as leased,
   count(*) filter(where state='leased' and lease_until<=statement_timestamp()) as expired,
   count(*) filter(where state='delivered') as delivered,
   count(*) filter(where (state in ('pending','retry') and next_attempt_at<=statement_timestamp()) or
    (state='leased' and lease_until<=statement_timestamp())) as claimable,
   coalesce(greatest(0,floor(extract(epoch from statement_timestamp()-min(created_at) filter(where state in ('pending','retry','leased'))))),0)::bigint as oldest_seconds
  from source_status
 ), cfg as (
  select coalesce((select enabled from m143_sheet_private.control where singleton),false) as enabled,
   (select count(*) from m143_sheet_private.workers where enabled and expires_at>statement_timestamp()) as active_workers,
   (select next_slot from m143_sheet_private.destination where singleton) as used,
   (select count(*) from m143_sheet_private.reservations) as reserved,
   (select count(*) from m143_sheet_private.outbox o join public.journals j on j.id=o.journal_id where o.source_revision<j.sheet_sync_revision) as superseded,
   (select count(*) from m143_sheet_private.outbox o join public.journals j on j.id=o.journal_id where o.source_revision>j.sheet_sync_revision) as future_jobs
 )
 select jsonb_build_object(
 'schema','jg-sheet-operator-health-v1',
 'deliveryEnabled',cfg.enabled,'activeWorkers',cfg.active_workers,
 'destinationConfigured',cfg.used is not null,'capacity',500,
 'usedSlots',cfg.used,'remainingSlots',500-cfg.used,'reservedSlots',cfg.reserved,
 'allocationConsistent',case when cfg.used is null then cfg.reserved=0 else cfg.used=cfg.reserved end,
 'sourceJournals',counts.journals,'missingCurrentJobs',counts.missing,
 'pendingCurrent',counts.pending,'retryCurrent',counts.retry,'leasedCurrent',counts.leased,
 'expiredCurrentLeases',counts.expired,'deliveredCurrent',counts.delivered,
 'claimableCurrent',counts.claimable,'oldestOutstandingSeconds',counts.oldest_seconds,
 'supersededJobs',cfg.superseded,'futureJobs',cfg.future_jobs,
 'status',case
  when cfg.future_jobs>0 or (cfg.used is null and cfg.reserved<>0) or (cfg.used is not null and cfg.used<>cfg.reserved) then 'inconsistent'
  when not cfg.enabled then 'disabled'
  when cfg.used is null then 'unconfigured'
  when cfg.used>=500 then 'capacity_full'
  when cfg.active_workers=0 then 'no_active_worker'
  when counts.missing>0 or counts.retry>0 or counts.expired>0 then 'degraded'
  when counts.pending+counts.leased>0 then 'backlog'
  else 'idle' end)
 from counts cross join cfg;
$fn$;
reset role;
revoke create on schema m143_sheet_private from m143_sheet_health_owner;
create function public.m143_sheet_operator_health()
returns jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_sheet_private.operator_health();
$fn$;
revoke all on function public.m143_sheet_operator_health(),m143_sheet_private.operator_health() from public,anon,authenticated,service_role;
grant execute on function public.m143_sheet_operator_health(),m143_sheet_private.operator_health() to service_role;
