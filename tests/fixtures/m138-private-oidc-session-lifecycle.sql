-- M-138 DISPOSABLE ONLY, NEVER DEPLOY to school Supabase or hosted environments.
-- Composed after M-137. No seed, external IdP, test control, or hold argument.
begin;
create role m138_auth_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create schema m138_auth_private authorization m138_auth_owner;
revoke all on schema m138_auth_private from public,anon,authenticated,service_role;
grant usage on schema m138_auth_private to service_role;
grant usage on schema public,m042_audit_prototype to m138_auth_owner;
-- Move the existing attempt table, not its secrets, out of exposed public.
revoke all on table public.m045_oidc_attempts from public,anon,authenticated,service_role;
revoke execute on function public.m045_create_staff_oidc_attempt(jsonb),
 public.m045_consume_staff_oidc_attempt(text,text) from public,anon,authenticated,service_role;
alter table public.m045_oidc_attempts set schema m138_auth_private;
alter table m138_auth_private.m045_oidc_attempts enable row level security;
grant select,insert,delete on m138_auth_private.m045_oidc_attempts to m138_auth_owner;
create policy m138_attempt_select on m138_auth_private.m045_oidc_attempts for select to m138_auth_owner using(true);
create policy m138_attempt_insert on m138_auth_private.m045_oidc_attempts for insert to m138_auth_owner with check(true);
create policy m138_attempt_delete on m138_auth_private.m045_oidc_attempts for delete to m138_auth_owner using(true);
-- Existing directory and sessions stay protected by RLS. Column UPDATE(active)
-- is only for SELECT FOR SHARE; WITH CHECK(false) prevents changing staff.
grant select(id,provider_subject,role,active,m047_auth_epoch),update(active)
 on m042_audit_prototype.staff_identities to m138_auth_owner;
create policy m138_identity_read on m042_audit_prototype.staff_identities for select to m138_auth_owner using(true);
create policy m138_identity_lock_only on m042_audit_prototype.staff_identities for update to m138_auth_owner using(true) with check(false);
grant select,insert,update(revoked_at) on public.m047_staff_sessions to m138_auth_owner;
create policy m138_session_read on public.m047_staff_sessions for select to m138_auth_owner using(true);
create policy m138_session_insert on public.m047_staff_sessions for insert to m138_auth_owner with check(true);
create policy m138_session_revoke on public.m047_staff_sessions for update to m138_auth_owner
 using(revoked_at is null) with check(revoked_at is not null);
-- Subject reassignment must invalidate existing sessions, just like role or active changes.
create or replace function m042_audit_prototype.m047_increment_auth_epoch()
returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
begin
 if new.role is distinct from old.role or new.active is distinct from old.active
    or new.provider_subject is distinct from old.provider_subject then
  new.m047_auth_epoch:=old.m047_auth_epoch+1;
 else new.m047_auth_epoch:=old.m047_auth_epoch; end if;
 return new;
end;
$fn$;
set local role m138_auth_owner;
create function m138_auth_private.m138_create_oidc_attempt(p_record jsonb)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_created bigint;
  v_expires bigint;
  v_inserted boolean;
  v_now_ms bigint;
begin
  -- Fixed whitelist, no arbitrary records or browser-supplied fields.
  if jsonb_typeof(p_record) is distinct from 'object' then
    raise exception 'M138_INVALID_ATTEMPT' using errcode='23514';
  end if;
  if (select count(*) from jsonb_object_keys(p_record))<>9
    or not (p_record ?& array['stateDigest','bindingDigest','nonce',
      'codeVerifier','issuer','clientId','redirectUri','createdAt','expiresAt'])
    or exists(select 1 from jsonb_each(p_record) e where e.key not in ('createdAt','expiresAt') and jsonb_typeof(e.value) is distinct from 'string')
    or jsonb_typeof(p_record->'createdAt') is distinct from 'number'
    or jsonb_typeof(p_record->'expiresAt') is distinct from 'number'
    or (p_record->>'createdAt') !~ '^[0-9]{13}$'
    or (p_record->>'expiresAt') !~ '^[0-9]{13}$'
    or (p_record->>'stateDigest') !~ '^[a-f0-9]{64}$'
    or (p_record->>'bindingDigest') !~ '^[a-f0-9]{64}$'
    or (p_record->>'nonce') !~ '^[A-Za-z0-9_-]{43}$'
    or (p_record->>'codeVerifier') !~ '^[A-Za-z0-9_-]{43}$'
    or length(p_record->>'issuer') not between 12 and 512
    or (p_record->>'issuer') !~ '^https://'
    or length(p_record->>'clientId') not between 8 and 128
    or length(p_record->>'redirectUri') not between 12 and 512
    or (p_record->>'redirectUri') !~ '^https://'
  then
    raise exception 'M045_INVALID_ATTEMPT' using errcode='23514';
  end if;
  v_created := (p_record->>'createdAt')::bigint;
  v_expires := (p_record->>'expiresAt')::bigint;
  v_now_ms := floor(extract(epoch from clock_timestamp())*1000)::bigint;
  if v_expires-v_created <> 300000
    or abs(v_now_ms-v_created)>60000 then
    raise exception 'M045_INVALID_ATTEMPT_CLOCK' using errcode='23514';
  end if;
  insert into m138_auth_private.m045_oidc_attempts (
    state_digest,binding_digest,nonce,code_verifier,issuer,client_id,
    redirect_uri,created_at_ms,expires_at_ms
  ) values (
    p_record->>'stateDigest',p_record->>'bindingDigest',
    p_record->>'nonce',p_record->>'codeVerifier',
    p_record->>'issuer',p_record->>'clientId',p_record->>'redirectUri',
    v_created,v_expires
  ) on conflict(state_digest) do nothing
  returning true into v_inserted;
  return coalesce(v_inserted,false);
end;
$fn$;

-- In one database statement, the matched secret is deleted and returned.
-- PostgreSQL row locking ensures competing consumers cannot both win.
-- Expired attempts are deleted too, but never returned as valid.
create function m138_auth_private.m138_consume_oidc_attempt(
  p_state_digest text,p_binding_digest text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_row m138_auth_private.m045_oidc_attempts%rowtype;
  v_now_ms bigint;
begin
  if p_state_digest !~ '^[a-f0-9]{64}$'
    or p_binding_digest !~ '^[a-f0-9]{64}$'
    or p_state_digest is null or p_binding_digest is null
  then
    return null;
  end if;
  delete from m138_auth_private.m045_oidc_attempts
  where state_digest=p_state_digest and binding_digest=p_binding_digest
  returning * into v_row;
  if not found then return null; end if;
  v_now_ms := floor(extract(epoch from clock_timestamp())*1000)::bigint;
  if v_row.expires_at_ms<=v_now_ms then return null; end if;
  return jsonb_build_object(
    'stateDigest',v_row.state_digest,
    'bindingDigest',v_row.binding_digest,
    'nonce',v_row.nonce,'codeVerifier',v_row.code_verifier,
    'issuer',v_row.issuer,'clientId',v_row.client_id,
    'redirectUri',v_row.redirect_uri,
    'createdAt',v_row.created_at_ms,'expiresAt',v_row.expires_at_ms
  );
end;
$fn$;


create function m138_auth_private.m138_lookup_staff(p_provider_subject text)
returns jsonb language sql security definer set search_path=pg_catalog,pg_temp as $fn$
 select jsonb_build_object('id',s.id,'provider_subject',s.provider_subject,'role',s.role,'active',s.active)
 from m042_audit_prototype.staff_identities s
 where p_provider_subject ~ '^oidc:[a-f0-9]{64}$' and s.provider_subject=p_provider_subject
  and s.active and s.role='academic_admin';
$fn$;
-- The trusted server has already verified issuer, subject, nonce and signature.
-- Recheck exact id+subject+role under a row lock at issuance. No browser ID/role.
create function m138_auth_private.m138_issue_staff_session(p_session_digest text,p_staff_id uuid,p_provider_subject text,p_expected_role text)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare v_epoch bigint; v_created boolean; v_now timestamptz;
begin
 if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
  or p_staff_id is null or p_provider_subject is null or p_provider_subject !~ '^oidc:[a-f0-9]{64}$'
  or p_expected_role is distinct from 'academic_admin' then return false;end if;
 select s.m047_auth_epoch into v_epoch from m042_audit_prototype.staff_identities s
  where s.id=p_staff_id and s.provider_subject=p_provider_subject and s.active
   and s.role=p_expected_role for share;
 if not found then return false;end if;
 v_now:=clock_timestamp();
 insert into public.m047_staff_sessions(session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at)
 values(p_session_digest,p_staff_id,p_expected_role,v_epoch,v_now,v_now+interval '1 hour')
 on conflict(session_digest) do nothing returning true into v_created;
 return coalesce(v_created,false);
end;
$fn$;
create function m138_auth_private.m138_resolve_staff_session(p_session_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare v_id uuid;v_role text;
begin
 if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$' then return null;end if;
 select t.staff_id,t.issued_role into v_id,v_role from public.m047_staff_sessions t
 join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_session_digest and t.revoked_at is null and t.expires_at>clock_timestamp()
  and s.active and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
 for share of t,s;
 if not found then return null;end if;
 return jsonb_build_object('staffId',v_id,'role',v_role);
end;
$fn$;
create function m138_auth_private.m138_revoke_staff_session(p_session_digest text)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare v_done boolean;
begin
 if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$' then return false;end if;
 update public.m047_staff_sessions set revoked_at=clock_timestamp()
 where session_digest=p_session_digest and revoked_at is null returning true into v_done;
 return coalesce(v_done,false);
end;
$fn$;
reset role;
create function public.m138_create_oidc_attempt(p_record jsonb)
returns boolean language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m138_auth_private.m138_create_oidc_attempt(p_record);
$fn$;
revoke all on function public.m138_create_oidc_attempt(jsonb),m138_auth_private.m138_create_oidc_attempt(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.m138_create_oidc_attempt(jsonb),m138_auth_private.m138_create_oidc_attempt(jsonb) to service_role;
create function public.m138_consume_oidc_attempt(p_state_digest text,p_binding_digest text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m138_auth_private.m138_consume_oidc_attempt(p_state_digest,p_binding_digest);
$fn$;
revoke all on function public.m138_consume_oidc_attempt(text,text),m138_auth_private.m138_consume_oidc_attempt(text,text) from public,anon,authenticated,service_role;
grant execute on function public.m138_consume_oidc_attempt(text,text),m138_auth_private.m138_consume_oidc_attempt(text,text) to service_role;
create function public.m138_lookup_staff(p_provider_subject text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m138_auth_private.m138_lookup_staff(p_provider_subject);
$fn$;
revoke all on function public.m138_lookup_staff(text),m138_auth_private.m138_lookup_staff(text) from public,anon,authenticated,service_role;
grant execute on function public.m138_lookup_staff(text),m138_auth_private.m138_lookup_staff(text) to service_role;
create function public.m138_issue_staff_session(p_session_digest text,p_staff_id uuid,p_provider_subject text,p_expected_role text)
returns boolean language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m138_auth_private.m138_issue_staff_session(p_session_digest,p_staff_id,p_provider_subject,p_expected_role);
$fn$;
revoke all on function public.m138_issue_staff_session(text,uuid,text,text),m138_auth_private.m138_issue_staff_session(text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.m138_issue_staff_session(text,uuid,text,text),m138_auth_private.m138_issue_staff_session(text,uuid,text,text) to service_role;
create function public.m138_resolve_staff_session(p_session_digest text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m138_auth_private.m138_resolve_staff_session(p_session_digest);
$fn$;
revoke all on function public.m138_resolve_staff_session(text),m138_auth_private.m138_resolve_staff_session(text) from public,anon,authenticated,service_role;
grant execute on function public.m138_resolve_staff_session(text),m138_auth_private.m138_resolve_staff_session(text) to service_role;
create function public.m138_revoke_staff_session(p_session_digest text)
returns boolean language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m138_auth_private.m138_revoke_staff_session(p_session_digest);
$fn$;
revoke all on function public.m138_revoke_staff_session(text),m138_auth_private.m138_revoke_staff_session(text) from public,anon,authenticated,service_role;
grant execute on function public.m138_revoke_staff_session(text),m138_auth_private.m138_revoke_staff_session(text) to service_role;
do $check$
declare r text;t text;act text;f text;oid_v oid;
begin
 if not exists(select 1 from pg_roles where rolname='m138_auth_owner' and not rolcanlogin and not rolsuper
  and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolinherit)
  or pg_has_role('service_role','m138_auth_owner','MEMBER')
  or pg_has_role('anon','m138_auth_owner','MEMBER') or pg_has_role('authenticated','m138_auth_owner','MEMBER')
 then raise exception 'M138_OWNER_DRIFT';end if;
 foreach t in array array['m138_auth_private.m045_oidc_attempts','public.m047_staff_sessions','m042_audit_prototype.staff_identities'] loop
  foreach r in array array['service_role','anon','authenticated'] loop
   foreach act in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,act) then raise exception 'M138_RAW_COLUMN_GRANT: % % %',r,t,act;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') then raise exception 'M138_RAW_DML: % %',r,t;end if;
  end loop;
 end loop;
 foreach f in array array['public.m045_create_staff_oidc_attempt(jsonb)','public.m045_consume_staff_oidc_attempt(text,text)',
  'public.m047_issue_staff_session(text,uuid)','public.m047_resolve_staff_session(text)','public.m047_revoke_staff_session(text)','public.m047_revoke_all_staff_sessions(uuid)'] loop
  if has_function_privilege('service_role',f,'EXECUTE') then raise exception 'M138_LEGACY_EXECUTE: %',f;end if;
 end loop;
 foreach f in array array['public.m138_create_oidc_attempt(jsonb)',
  'm138_auth_private.m138_create_oidc_attempt(jsonb)',
  'public.m138_consume_oidc_attempt(text,text)',
  'm138_auth_private.m138_consume_oidc_attempt(text,text)',
  'public.m138_lookup_staff(text)',
  'm138_auth_private.m138_lookup_staff(text)',
  'public.m138_issue_staff_session(text,uuid,text,text)',
  'm138_auth_private.m138_issue_staff_session(text,uuid,text,text)',
  'public.m138_resolve_staff_session(text)',
  'm138_auth_private.m138_resolve_staff_session(text)',
  'public.m138_revoke_staff_session(text)',
  'm138_auth_private.m138_revoke_staff_session(text)'] loop
  oid_v:=to_regprocedure(f);
  if oid_v is null or has_function_privilege('anon',oid_v,'EXECUTE') or has_function_privilege('authenticated',oid_v,'EXECUTE')
   or not has_function_privilege('service_role',oid_v,'EXECUTE')
   or not exists(select 1 from pg_proc p join pg_roles o on o.oid=p.proowner where p.oid=oid_v
    and p.prosecdef=(f like 'm138_auth_private.%')
    and (not p.prosecdef or o.rolname='m138_auth_owner')
    and exists(select 1 from unnest(p.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp'))
  then raise exception 'M138_RPC_DRIFT: %',f;end if;
 end loop;
 if has_any_column_privilege('m138_auth_owner','public.students','SELECT')
  or has_any_column_privilege('m138_auth_owner','public.students','INSERT')
  or has_any_column_privilege('m138_auth_owner','public.students','UPDATE')
  or has_table_privilege('m138_auth_owner','public.students','DELETE')
  or has_any_column_privilege('m138_auth_owner','public.m049_staff_student_scopes','SELECT')
  or has_table_privilege('m138_auth_owner','public.student_report_draft_archives','INSERT')
  or has_any_column_privilege('m138_auth_owner','m042_audit_prototype.staff_identities','INSERT')
  or has_column_privilege('m138_auth_owner','m042_audit_prototype.staff_identities','role','UPDATE')
  or has_table_privilege('m138_auth_owner','public.m047_staff_sessions','DELETE')
  or has_any_column_privilege('m138_auth_owner','m138_auth_private.m045_oidc_attempts','UPDATE')
  or has_schema_privilege('anon','m138_auth_private','USAGE')
  or has_schema_privilege('authenticated','m138_auth_private','USAGE')
  or has_schema_privilege('service_role','m138_auth_private','CREATE')
 then raise exception 'M138_OWNER_BOUNDARY';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
