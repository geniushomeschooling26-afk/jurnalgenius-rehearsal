-- M-143E3B3: bounded destination reservations. No real spreadsheet binding is seeded.
-- One immutable binding, 500 slots, 134 rows x 12 columns per slot. Never recycle slots.
create table m143_sheet_private.destination(
 singleton boolean primary key check(singleton),
 spreadsheet_id text not null check(spreadsheet_id ~ '^[A-Za-z0-9_-]{20,100}$'),
 sheet_id integer not null check(sheet_id>=0),
 next_slot integer not null default 0 check(next_slot between 0 and 500)
);
create table m143_sheet_private.reservations(
 job_id uuid primary key references m143_sheet_private.outbox(id),
 slot integer not null unique check(slot between 0 and 499),
 created_at timestamptz not null default clock_timestamp()
);
alter table m143_sheet_private.destination enable row level security;
alter table m143_sheet_private.reservations enable row level security;
revoke all on m143_sheet_private.destination,m143_sheet_private.reservations from public,anon,authenticated,service_role;
grant select,update(next_slot) on m143_sheet_private.destination to m143_sheet_worker_owner;
grant select,insert(job_id,slot) on m143_sheet_private.reservations to m143_sheet_worker_owner;
create policy m143_sheet_destination_read on m143_sheet_private.destination for select to m143_sheet_worker_owner using(true);
create policy m143_sheet_destination_allocate on m143_sheet_private.destination for update to m143_sheet_worker_owner using(true) with check(true);
create policy m143_sheet_reservation_read on m143_sheet_private.reservations for select to m143_sheet_worker_owner using(true);
create policy m143_sheet_reservation_insert on m143_sheet_private.reservations for insert to m143_sheet_worker_owner with check(true);
grant create on schema m143_sheet_private to m143_sheet_worker_owner;
set local role m143_sheet_worker_owner;
create function m143_sheet_private.reserve_destination(p_digest text,p_journal uuid,p_job uuid,p_lease uuid,p_revision integer,p_payload_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare w uuid;expiry timestamptz;j m143_sheet_private.outbox%rowtype;b m143_sheet_private.destination%rowtype;s integer;
 denied jsonb:=jsonb_build_object('success',false,'code','SHEET_WORKER_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_journal is null or p_job is null or p_lease is null or p_revision is null or p_revision<0 or p_payload_digest is null or p_payload_digest !~ '^[a-f0-9]{64}$' then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 perform 1 from m143_sheet_private.control where singleton and enabled for share;
 if not found then return denied;end if;
 select id,expires_at into w,expiry from m143_sheet_private.workers where digest=p_digest and enabled and expires_at>clock_timestamp() for share;
 if not found then return denied;end if;
 select * into j from m143_sheet_private.outbox where id=p_job and journal_id=p_journal for update;
 if j.id is null or j.source_revision<>p_revision or j.digest<>p_payload_digest or j.state<>'leased' or j.lease_worker is distinct from w or j.lease_token is distinct from p_lease or j.lease_until<=clock_timestamp() then return jsonb_build_object('success',false,'code','SHEET_LEASE_DENIED');end if;
 if expiry<=clock_timestamp() then return denied;end if;
 if exists(select 1 from m143_sheet_private.outbox n where n.journal_id=j.journal_id and n.source_revision>j.source_revision) then return jsonb_build_object('success',false,'code','SHEET_SUPERSEDED');end if;
 -- Lock only the allocator, never source rows. Check lease again after waiting.
 select * into b from m143_sheet_private.destination where singleton for update;
 if not found then return jsonb_build_object('success',false,'code','SHEET_DESTINATION_UNCONFIGURED');end if;
 if expiry<=clock_timestamp() then return denied;end if;
 if j.lease_until<=clock_timestamp() then return jsonb_build_object('success',false,'code','SHEET_LEASE_DENIED');end if;
 if exists(select 1 from m143_sheet_private.outbox n where n.journal_id=j.journal_id and n.source_revision>j.source_revision) then return jsonb_build_object('success',false,'code','SHEET_SUPERSEDED');end if;
 select slot into s from m143_sheet_private.reservations where job_id=j.id;
 if not found then
  if b.next_slot>=500 then return jsonb_build_object('success',false,'code','SHEET_DESTINATION_FULL');end if;
  s:=b.next_slot;
  insert into m143_sheet_private.reservations(job_id,slot) values(j.id,s);
  update m143_sheet_private.destination set next_slot=next_slot+1 where singleton;
 end if;
 return jsonb_build_object('success',true,'jobId',j.id,'journalId',j.journal_id,'revision',j.source_revision,'digest',j.digest,'spreadsheetId',b.spreadsheet_id,'sheetId',b.sheet_id,'slot',s);
end;$fn$;
reset role;
revoke create on schema m143_sheet_private from m143_sheet_worker_owner;
create function public.m143_sheet_reserve(p_digest text,p_journal uuid,p_job uuid,p_lease uuid,p_revision integer,p_payload_digest text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_sheet_private.reserve_destination(p_digest,p_journal,p_job,p_lease,p_revision,p_payload_digest);
$fn$;
revoke all on function public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text),m143_sheet_private.reserve_destination(text,uuid,uuid,uuid,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text),m143_sheet_private.reserve_destination(text,uuid,uuid,uuid,integer,text) to service_role;
