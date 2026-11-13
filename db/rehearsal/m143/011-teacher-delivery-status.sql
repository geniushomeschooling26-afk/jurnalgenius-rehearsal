-- M-143E3C2: teacher-owned journal delivery metadata, no student payload or worker credentials.
create role m143_delivery_status_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_delivery_private;
revoke all on schema m143_delivery_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_delivery_private to m143_delivery_status_owner;
grant usage on schema m143_delivery_private to service_role;
grant usage on schema public,m143_teacher_private,m143_sheet_private to m143_delivery_status_owner;
grant select(digest,teacher_id,auth_epoch,expires_at,revoked_at),update(revoked_at) on m143_teacher_private.sessions to m143_delivery_status_owner;
grant select(id,revision),update(revision) on public.m082_master_epoch to m143_delivery_status_owner;
grant select(id,is_active,m140_counselor_epoch) on public.teachers to m143_delivery_status_owner;
grant select(id,teacher_id,sheet_sync_revision) on public.journals to m143_delivery_status_owner;
grant select(journal_id,source_revision,state,lease_until) on m143_sheet_private.outbox to m143_delivery_status_owner;
create policy m143_delivery_session_read on m143_teacher_private.sessions for select to m143_delivery_status_owner using(true);
create policy m143_delivery_session_lock on m143_teacher_private.sessions for update to m143_delivery_status_owner using(true) with check(false);
create policy m143_delivery_epoch_read on public.m082_master_epoch for select to m143_delivery_status_owner using(true);
create policy m143_delivery_epoch_lock on public.m082_master_epoch for update to m143_delivery_status_owner using(true) with check(false);
create policy m143_delivery_teacher_read on public.teachers for select to m143_delivery_status_owner using(true);
create policy m143_delivery_journal_read on public.journals for select to m143_delivery_status_owner using(true);
create policy m143_delivery_outbox_read on m143_sheet_private.outbox for select to m143_delivery_status_owner using(true);
set local role m143_delivery_status_owner;
create function m143_delivery_private.teacher_status(p_digest text,p_journal uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid;epoch bigint;expiry timestamptz;result jsonb;
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_journal is null then return null;end if;
 select teacher_id,auth_epoch,expires_at into actor,epoch,expiry from m143_teacher_private.sessions
 where digest=p_digest and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then return null;end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 perform 1 from public.teachers where id=actor and is_active and m140_counselor_epoch=epoch;
 if not found then return null;end if;
 -- Same ownership scope as history metadata; never reads students or assignments.
 -- One statement snapshot pairs the source revision and its immutable outbox row.
 select jsonb_build_object('success',true,'journalId',j.id,'sourceRevision',j.sheet_sync_revision,
 'latestAcknowledgedRevision',(select max(o.source_revision) from m143_sheet_private.outbox o where o.journal_id=j.id and o.source_revision<=j.sheet_sync_revision and o.state='delivered'),
 'state',case when c.state is null then 'missing'
  when c.state='delivered' then 'acknowledged'
  when c.state='leased' and c.lease_until<=clock_timestamp() then 'lease_expired'
  else c.state end)
 into result from public.journals j left join m143_sheet_private.outbox c
 on c.journal_id=j.id and c.source_revision=j.sheet_sync_revision
 where j.id=p_journal and j.teacher_id=actor;
 if expiry<=clock_timestamp() then return null;end if;
 return result;
end;$fn$;
reset role;
revoke create on schema m143_delivery_private from m143_delivery_status_owner;
create function public.m143_teacher_delivery_status(p_digest text,p_journal uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_delivery_private.teacher_status(p_digest,p_journal);
$fn$;
revoke all on function public.m143_teacher_delivery_status(text,uuid),m143_delivery_private.teacher_status(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m143_teacher_delivery_status(text,uuid),m143_delivery_private.teacher_status(text,uuid) to service_role;
