-- M-143E3C4B: explicit individual operator grant, read-only aggregate, default closed.
create role m143_operator_health_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_operator_private;
revoke all on schema m143_operator_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_operator_private to m143_operator_health_owner;
grant usage on schema m143_operator_private to service_role;
grant usage on schema public,m042_audit_prototype,m143_sheet_private to m143_operator_health_owner;
create table m143_operator_private.grants(
 staff_id uuid primary key references m042_audit_prototype.staff_identities(id),
 enabled boolean not null default false
);
alter table m143_operator_private.grants enable row level security;
revoke all on m143_operator_private.grants from public,anon,authenticated,service_role;
grant select(staff_id,enabled),update(enabled) on m143_operator_private.grants to m143_operator_health_owner;
grant select(session_digest,staff_id,expires_at,revoked_at,issued_role,auth_epoch),update(revoked_at) on public.m047_staff_sessions to m143_operator_health_owner;
grant select(id,active,role,m047_auth_epoch),update(active) on m042_audit_prototype.staff_identities to m143_operator_health_owner;
create policy m143_operator_grant_read on m143_operator_private.grants for select to m143_operator_health_owner using(true);
create policy m143_operator_grant_lock on m143_operator_private.grants for update to m143_operator_health_owner using(true) with check(false);
create policy m143_operator_session_read on public.m047_staff_sessions for select to m143_operator_health_owner using(true);
create policy m143_operator_session_lock on public.m047_staff_sessions for update to m143_operator_health_owner using(true) with check(false);
create policy m143_operator_staff_read on m042_audit_prototype.staff_identities for select to m143_operator_health_owner using(true);
create policy m143_operator_staff_lock on m042_audit_prototype.staff_identities for update to m143_operator_health_owner using(true) with check(false);
grant execute on function m143_sheet_private.operator_health() to m143_operator_health_owner;
set local role m143_operator_health_owner;
create function m143_operator_private.read_health(p_digest text,p_action text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid; expiry timestamptz; h jsonb;
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','health') then return null;end if;
 select t.staff_id,t.expires_at into actor,expiry from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp() and s.active and s.role='academic_admin'
 and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch for share of t,s;
 if not found then return null;end if;
 perform 1 from m143_operator_private.grants where staff_id=actor and enabled for share;
 if not found or expiry<=clock_timestamp() then return null;end if;
 if p_action='bootstrap' then return jsonb_build_object('success',true);end if;
 h:=m143_sheet_private.operator_health();
 if expiry<=clock_timestamp() then return null;end if;
 return jsonb_build_object('success',true,'health',h);
end;$fn$;
reset role;
revoke create on schema m143_operator_private from m143_operator_health_owner;
create function public.m143_operator_health(p_digest text,p_action text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_operator_private.read_health(p_digest,p_action);
$fn$;
revoke all on function public.m143_operator_health(text,text),m143_operator_private.read_health(text,text) from public,anon,authenticated,service_role;
grant execute on function public.m143_operator_health(text,text),m143_operator_private.read_health(text,text) to service_role;
