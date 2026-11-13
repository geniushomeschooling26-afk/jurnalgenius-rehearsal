-- M-045 EPHEMERAL CI FIXTURE ONLY. Not a Supabase migration.
-- This file must NEVER be applied to staging or production.
-- Public PostgREST RPCs use SECURITY INVOKER, explicitly service_role only.
begin;
create table public.m045_oidc_attempts (
  state_digest text primary key check (state_digest ~ '^[a-f0-9]{64}$'),
  binding_digest text not null check (binding_digest ~ '^[a-f0-9]{64}$'),
  nonce text not null check (nonce ~ '^[A-Za-z0-9_-]{43}$'),
  code_verifier text not null check (code_verifier ~ '^[A-Za-z0-9_-]{43}$'),
  issuer text not null check (length(issuer) between 12 and 512
    and issuer ~ '^https://'),
  client_id text not null check (length(client_id) between 8 and 128),
  redirect_uri text not null check (length(redirect_uri) between 12 and 512
    and redirect_uri ~ '^https://'),
  created_at_ms bigint not null,
  expires_at_ms bigint not null,
  constraint m045_exact_five_minute_ttl check (expires_at_ms-created_at_ms=300000)
);
create index m045_oidc_attempt_expiry_idx
  on public.m045_oidc_attempts(expires_at_ms);
alter table public.m045_oidc_attempts enable row level security;
revoke all on public.m045_oidc_attempts from public,anon,authenticated;
grant select,insert,delete on public.m045_oidc_attempts to service_role;
-- Do NOT grant UPDATE. Old verifier/nonce must never be replaced.

create function public.m045_create_staff_oidc_attempt(p_record jsonb)
returns boolean language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_created bigint;
  v_expires bigint;
  v_inserted boolean;
  v_now_ms bigint;
begin
  -- Fixed whitelist, no arbitrary records or browser-supplied fields.
  if jsonb_typeof(p_record) <> 'object'
    or (select count(*) from jsonb_object_keys(p_record))<>9
    or not (p_record ?& array['stateDigest','bindingDigest','nonce',
      'codeVerifier','issuer','clientId','redirectUri','createdAt','expiresAt'])
    or jsonb_typeof(p_record->'createdAt')<>'number'
    or jsonb_typeof(p_record->'expiresAt')<>'number'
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
  insert into public.m045_oidc_attempts (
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
create function public.m045_consume_staff_oidc_attempt(
  p_state_digest text,p_binding_digest text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_row public.m045_oidc_attempts%rowtype;
  v_now_ms bigint;
begin
  if p_state_digest !~ '^[a-f0-9]{64}$'
    or p_binding_digest !~ '^[a-f0-9]{64}$'
    or p_state_digest is null or p_binding_digest is null
  then
    return null;
  end if;
  delete from public.m045_oidc_attempts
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

revoke all on function public.m045_create_staff_oidc_attempt(jsonb)
  from public,anon,authenticated;
revoke all on function public.m045_consume_staff_oidc_attempt(text,text)
  from public,anon,authenticated;
grant execute on function public.m045_create_staff_oidc_attempt(jsonb)
  to service_role;
grant execute on function public.m045_consume_staff_oidc_attempt(text,text)
  to service_role;
commit;
