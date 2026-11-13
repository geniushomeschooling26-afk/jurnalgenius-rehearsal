-- M-047 EPHEMERAL GITHUB ACTIONS CI FIXTURE. NOT a Supabase migration.
-- Never run against staging/production. No application login routes use this.
-- The m042_audit_prototype.staff_identities table is installed earlier in CI.
begin;

-- Each status/role transition increments a monotonic authorization epoch.
-- A previous session must never reactivate after a role is reverted or an
-- inactive staff account is subsequently re-enabled.
alter table m042_audit_prototype.staff_identities
  add column m047_auth_epoch bigint not null default 0
  check (m047_auth_epoch>=0);
create function m042_audit_prototype.m047_increment_auth_epoch()
returns trigger language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
begin
  if new.role is distinct from old.role
    or new.active is distinct from old.active then
    new.m047_auth_epoch:=old.m047_auth_epoch+1;
  else
    new.m047_auth_epoch:=old.m047_auth_epoch;
  end if;
  return new;
end;
$fn$;
revoke all on function m042_audit_prototype.m047_increment_auth_epoch()
  from public,anon,authenticated;
grant execute on function m042_audit_prototype.m047_increment_auth_epoch()
  to service_role;
create trigger m047_staff_authorization_epoch
before update on m042_audit_prototype.staff_identities
for each row execute function m042_audit_prototype.m047_increment_auth_epoch();

-- Synthetic identities retained only while disposable CI PostgreSQL exists.
insert into m042_audit_prototype.staff_identities
  (id,provider_subject,role,active)
values
  ('47000000-0000-4000-8000-000000000001','idp:m047-admin-active-001','academic_admin',true),
  ('47000000-0000-4000-8000-000000000002','idp:m047-auditor-active-002','academic_auditor',true),
  ('47000000-0000-4000-8000-000000000003','idp:m047-admin-inactive-003','academic_admin',false);

create table public.m047_staff_sessions (
  session_digest text primary key check (session_digest ~ '^[a-f0-9]{64}$'),
  staff_id uuid not null references m042_audit_prototype.staff_identities(id)
    on delete restrict,
  issued_role text not null check (issued_role in ('academic_admin','academic_auditor')),
  auth_epoch bigint not null check (auth_epoch>=0),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint m047_expires_after_creation
    check (expires_at = created_at + interval '1 hour'),
  constraint m047_revoke_after_creation
    check (revoked_at is null or revoked_at >= created_at)
);
create index m047_staff_session_owner_idx on public.m047_staff_sessions
  (staff_id,expires_at desc);
create index m047_staff_session_expiry_idx on public.m047_staff_sessions
  (expires_at);
alter table public.m047_staff_sessions enable row level security;
revoke all on public.m047_staff_sessions from public,anon,authenticated;
grant select,insert,update(revoked_at) on public.m047_staff_sessions to service_role;

-- Issue only to a *currently active* person; snapshot current role so changing
-- staff role later invalidates old sessions rather than silently elevating.
create function public.m047_issue_staff_session(
  p_session_digest text, p_staff_id uuid
) returns boolean
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_role text;
  v_epoch bigint;
  v_created boolean;
  v_now timestamptz;
begin
  if p_session_digest is null
     or p_session_digest !~ '^[a-f0-9]{64}$'
     or p_staff_id is null then return false; end if;
  select s.role,s.m047_auth_epoch into v_role,v_epoch
  from m042_audit_prototype.staff_identities s
  where s.id=p_staff_id and s.active=true
    and s.role in ('academic_admin','academic_auditor');
  if not found then return false; end if;
  v_now := clock_timestamp();
  insert into public.m047_staff_sessions (
    session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at
  ) values (
    p_session_digest,p_staff_id,v_role,v_epoch,v_now,v_now+interval '1 hour'
  ) on conflict (session_digest) do nothing returning true into v_created;
  return coalesce(v_created,false);
end;
$fn$;

-- Validate on EVERY privileged request against the *live* staff directory.
-- No trust in role claims, browser headers or issued-role snapshot alone.
create function public.m047_resolve_staff_session(
  p_session_digest text
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_staff_id uuid;
  v_role text;
begin
  if p_session_digest is null
    or p_session_digest !~ '^[a-f0-9]{64}$' then return null; end if;
  select t.staff_id,t.issued_role into v_staff_id,v_role
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role=t.issued_role
    and s.m047_auth_epoch=t.auth_epoch;
  if not found then return null; end if;
  return jsonb_build_object('staffId',v_staff_id,'role',v_role);
end;
$fn$;

create function public.m047_revoke_staff_session(
  p_session_digest text
) returns boolean
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_revoked boolean;
begin
  if p_session_digest is null
    or p_session_digest !~ '^[a-f0-9]{64}$' then return false; end if;
  update public.m047_staff_sessions
  set revoked_at=clock_timestamp()
  where session_digest=p_session_digest and revoked_at is null
  returning true into v_revoked;
  return coalesce(v_revoked,false);
end;
$fn$;

-- Server-side administrative revocation ONLY. Never expose through an
-- unguarded HTTP handler. Removing staff access invalidates all sessions.
create function public.m047_revoke_all_staff_sessions(
  p_staff_id uuid
) returns integer
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_count integer;
begin
  if p_staff_id is null then return 0; end if;
  update public.m047_staff_sessions
  set revoked_at=clock_timestamp()
  where staff_id=p_staff_id and revoked_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$fn$;

revoke all on function public.m047_issue_staff_session(text,uuid)
  from public,anon,authenticated;
revoke all on function public.m047_resolve_staff_session(text)
  from public,anon,authenticated;
revoke all on function public.m047_revoke_staff_session(text)
  from public,anon,authenticated;
revoke all on function public.m047_revoke_all_staff_sessions(uuid)
  from public,anon,authenticated;
grant execute on function public.m047_issue_staff_session(text,uuid)
  to service_role;
grant execute on function public.m047_resolve_staff_session(text)
  to service_role;
grant execute on function public.m047_revoke_staff_session(text)
  to service_role;
grant execute on function public.m047_revoke_all_staff_sessions(uuid)
  to service_role;
commit;
