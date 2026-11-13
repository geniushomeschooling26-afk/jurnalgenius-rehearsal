-- M-143A REVIEW CANDIDATE ONLY. NOT a deployment migration.
-- Apply in ONE transaction via psql --single-transaction, on disposable clone only.
-- Requires all 14 existing baseline migrations. No role/account/grant enrollment or open barrier.
-- Remaining master/student/journal/academic/archive guarded writers NOT installed here.
-- Source lineage: M042/M045/M047/M049/M059/M082/M138/M140/M141/M142.

-- Partial pack: deliberately deny other source writers until M-143B/C replacements exist.
revoke insert,update,delete,truncate,references,trigger on public.students,public.teachers,public.subjects,public.journals,public.journal_students,public.student_academic_profiles,public.student_monthly_attitudes,public.student_report_draft_archives,public.journal_audit_logs from public,anon,authenticated,service_role;
revoke execute on function public.create_journal_from_payload(jsonb),public.update_journal_from_payload(jsonb),public.admin_save_student_academic_profile(uuid,integer,jsonb),public.admin_save_monthly_attitudes(uuid,date,integer,jsonb) from public,anon,authenticated,service_role;
-- Restrict new objects even if the migration role inherited a platform default grant.
alter default privileges in schema public revoke all on tables from public,anon,authenticated,service_role;
alter default privileges in schema public revoke execute on functions from public,anon,authenticated,service_role;

create schema m042_audit_prototype;
revoke all on schema m042_audit_prototype from public, anon, authenticated;
revoke all on schema m042_audit_prototype from service_role;

create table m042_audit_prototype.staff_identities (
  id uuid primary key default gen_random_uuid(),
  provider_subject text not null unique
    check (length(provider_subject) between 12 and 160
      and provider_subject ~ '^[a-zA-Z0-9:._-]+$'),
  role text not null check (role in ('academic_admin','academic_auditor')),
  active boolean not null default false,
  enrolled_at timestamptz not null default now()
);
alter table m042_audit_prototype.staff_identities enable row level security;
revoke all on m042_audit_prototype.staff_identities from public,anon,authenticated;
revoke all on m042_audit_prototype.staff_identities from service_role;

create table m042_audit_prototype.academic_action_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id)
    on delete restrict,
  request_id text not null
    check (request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  login_ref text not null
    check (login_ref ~ '^[a-f0-9]{24}$'),
  action text not null check (action in (
    'draft_snapshot_create','draft_export','counselor_review',
    'academic_profile_save','academic_attitudes_save'
  )),
  outcome text not null check (outcome in ('success','reused')),
  target_type text not null
    check (target_type in ('draft_archive','counselor_report','student_profile','student_attitudes')),
  target_id uuid not null,
  format text check (format in ('pdf','xlsx')),
  decision text check (decision in ('verify','request_revision')),
  created_at timestamptz not null default now(),
  constraint m042_action_target_match check (
    (action in ('draft_snapshot_create','draft_export') and target_type='draft_archive')
    or (action='counselor_review' and target_type='counselor_report')
    or (action='academic_profile_save' and target_type='student_profile')
    or (action='academic_attitudes_save' and target_type='student_attitudes')
  ),
  constraint m042_action_metadata_match check (
    (action='draft_export' and format is not null
      or action<>'draft_export' and format is null)
    and (action='counselor_review' and decision is not null
      or action<>'counselor_review' and decision is null)
  ),
  constraint m042_outcome_match check (
    outcome='success' or (outcome='reused' and action='draft_snapshot_create')
  ),
  constraint m042_one_action_per_request unique (request_id,action)
);
create index m042_audit_actor_history
  on m042_audit_prototype.academic_action_events(actor_id,created_at desc,id desc);
create index m042_audit_target_history
  on m042_audit_prototype.academic_action_events(target_type,target_id,created_at desc,id desc);
alter table m042_audit_prototype.academic_action_events enable row level security;
revoke all on m042_audit_prototype.academic_action_events from public,anon,authenticated;
revoke all on m042_audit_prototype.academic_action_events from service_role;

create function m042_audit_prototype.validate_action_actor()
returns trigger language plpgsql security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  if not exists (
    select 1 from m042_audit_prototype.staff_identities s
    where s.id=new.actor_id and s.active and s.role='academic_admin'
  ) then
    raise exception 'M042_ACTOR_NOT_ACTIVE_ACADEMIC_ADMIN' using errcode='23514';
  end if;
  -- Database owns event time: a caller cannot backdate a future audit event.
  new.created_at:=clock_timestamp();
  return new;
end;
$$;
revoke all on function m042_audit_prototype.validate_action_actor() from public,anon,authenticated;

create trigger m042_validate_action_actor
before insert on m042_audit_prototype.academic_action_events
for each row execute function m042_audit_prototype.validate_action_actor();

create function m042_audit_prototype.prevent_action_mutation()
returns trigger language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $$
begin
  raise exception 'M042_AUDIT_APPEND_ONLY' using errcode='23514';
end;
$$;
revoke all on function m042_audit_prototype.prevent_action_mutation() from public,anon,authenticated;

create trigger m042_prevent_action_mutation
before update or delete on m042_audit_prototype.academic_action_events
for each row execute function m042_audit_prototype.prevent_action_mutation();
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

create trigger m047_staff_authorization_epoch
before update on m042_audit_prototype.staff_identities
for each row execute function m042_audit_prototype.m047_increment_auth_epoch();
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
revoke all on public.m047_staff_sessions from service_role;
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
revoke all on public.m045_oidc_attempts from service_role;

create table public.m049_staff_student_scopes(
 staff_id uuid not null references m042_audit_prototype.staff_identities(id) on delete restrict,
 student_id uuid not null references public.students(id) on delete restrict,
 grant_kind text not null check(grant_kind in ('read','manage')),primary key(staff_id,student_id)
);
create index m049_student_scopes_reverse_idx on public.m049_staff_student_scopes(student_id,staff_id);
alter table public.m049_staff_student_scopes enable row level security;
revoke all on public.m049_staff_student_scopes from public,anon,authenticated,service_role;
create table public.m059_student_write_gates(
 student_id uuid primary key references public.students(id) on delete restrict,
 revision bigint not null default 0 check(revision>=0),
 updated_at timestamptz not null default now()
);
alter table public.m059_student_write_gates enable row level security;
revoke all on public.m059_student_write_gates from public,anon,authenticated,service_role;
-- Backfill existing real student IDs only; no identities or grants are created.
insert into public.m059_student_write_gates(student_id) select id from public.students;
create table public.m082_master_epoch(id smallint primary key check(id=1),revision bigint not null default 0 check(revision>=0));
insert into public.m082_master_epoch(id,revision) values(1,0);
alter table public.m082_master_epoch enable row level security;
revoke all on public.m082_master_epoch from public,anon,authenticated,service_role;

create role m138_auth_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create schema m138_auth_private authorization m138_auth_owner;
revoke all on schema m138_auth_private from public,anon,authenticated,service_role;
grant usage on schema m138_auth_private to service_role;
grant usage on schema public,m042_audit_prototype to m138_auth_owner;
revoke all on table public.m045_oidc_attempts from public,anon,authenticated,service_role;

alter table public.m045_oidc_attempts set schema m138_auth_private;
alter table m138_auth_private.m045_oidc_attempts enable row level security;
grant select,insert,delete on m138_auth_private.m045_oidc_attempts to m138_auth_owner;
create policy m138_attempt_select on m138_auth_private.m045_oidc_attempts for select to m138_auth_owner using(true);
create policy m138_attempt_insert on m138_auth_private.m045_oidc_attempts for insert to m138_auth_owner with check(true);
create policy m138_attempt_delete on m138_auth_private.m045_oidc_attempts for delete to m138_auth_owner using(true);
grant select(id,provider_subject,role,active,m047_auth_epoch),update(active)
 on m042_audit_prototype.staff_identities to m138_auth_owner;
create policy m138_identity_read on m042_audit_prototype.staff_identities for select to m138_auth_owner using(true);
create policy m138_identity_lock_only on m042_audit_prototype.staff_identities for update to m138_auth_owner using(true) with check(false);
grant select,insert,update(revoked_at) on public.m047_staff_sessions to m138_auth_owner;
create policy m138_session_read on public.m047_staff_sessions for select to m138_auth_owner using(true);
create policy m138_session_insert on public.m047_staff_sessions for insert to m138_auth_owner with check(true);
create policy m138_session_revoke on public.m047_staff_sessions for update to m138_auth_owner
 using(revoked_at is null) with check(revoked_at is not null);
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
  if to_regprocedure(f) is not null then raise exception 'M143_LEGACY_AUTH_PRESENT: %',f;end if;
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

-- Reviewed candidate section m140-counselor-scoped-writer
create role m140_counselor_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create schema m140_counselor_private;
revoke all on schema m140_counselor_private from public,anon,authenticated,service_role;
grant usage on schema m140_counselor_private to service_role,m140_counselor_owner;
grant usage on schema public to m140_counselor_owner;
create table m140_counselor_private.control(singleton boolean primary key check(singleton),writes_open boolean not null);
insert into m140_counselor_private.control values(true,false);
alter table public.teachers add column m140_counselor_epoch bigint not null default 0 check(m140_counselor_epoch>=0);
create function m140_counselor_private.bump_teacher_epoch()
returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
begin
 if new.is_active is distinct from old.is_active or new.code is distinct from old.code then
  new.m140_counselor_epoch:=old.m140_counselor_epoch+1;
 else new.m140_counselor_epoch:=old.m140_counselor_epoch;end if;
 return new;
end;
$fn$;
revoke all on function m140_counselor_private.bump_teacher_epoch() from public,anon,authenticated,service_role;
create trigger m140_teacher_epoch before update on public.teachers
 for each row execute function m140_counselor_private.bump_teacher_epoch();
create table m140_counselor_private.sessions(
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 teacher_id uuid not null references public.teachers(id),
 auth_epoch bigint not null check(auth_epoch>=0),
 expires_at timestamptz not null,revoked_at timestamptz
);
create table m140_counselor_private.grants(
 teacher_id uuid not null references public.teachers(id),
 student_id uuid not null references public.students(id),
 report_month date not null check(report_month=date_trunc('month',report_month)::date),
 enabled boolean not null default false,
 primary key(teacher_id,student_id,report_month)
);
create table public.m140_counselor_write_audits(
 request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
 actor_teacher_id uuid not null references public.teachers(id),
 report_id uuid not null references public.counselor_reports(id),
 student_id uuid not null references public.students(id),
 report_month date not null,action text not null check(action in ('created','edited','submitted')),
 report_version integer not null check(report_version>0),gate_revision bigint not null check(gate_revision>0),
 created_at timestamptz not null default clock_timestamp()
);
revoke insert,update,delete,truncate,references,trigger on public.counselor_reports,public.counselor_report_events from service_role;
revoke execute on function public.counselor_write_report(uuid,text,jsonb),
 public.admin_review_counselor_report(uuid,text,integer,text) from public,anon,authenticated,service_role;
do $old$
begin
 if to_regprocedure('public.m054_reopen_submitted_counselor_candidate(uuid,uuid,integer,text)') is not null then
  execute 'revoke execute on function public.m054_reopen_submitted_counselor_candidate(uuid,uuid,integer,text) from public,anon,authenticated,service_role';
 end if;
end;
$old$;

alter table m140_counselor_private.control enable row level security;
grant select,update(writes_open) on m140_counselor_private.control to m140_counselor_owner;
create policy m140_control_read on m140_counselor_private.control for select to m140_counselor_owner using(true);
create policy m140_control_lock_only on m140_counselor_private.control for update to m140_counselor_owner using(true) with check(false);

alter table m140_counselor_private.sessions enable row level security;
grant select,update(revoked_at) on m140_counselor_private.sessions to m140_counselor_owner;
create policy m140_session_read on m140_counselor_private.sessions for select to m140_counselor_owner using(true);
create policy m140_session_lock_only on m140_counselor_private.sessions for update to m140_counselor_owner using(true) with check(false);

alter table m140_counselor_private.grants enable row level security;
grant select,update(enabled) on m140_counselor_private.grants to m140_counselor_owner;
create policy m140_grant_read on m140_counselor_private.grants for select to m140_counselor_owner using(true);
create policy m140_grant_lock_only on m140_counselor_private.grants for update to m140_counselor_owner using(true) with check(false);

alter table public.teachers enable row level security;
grant select,update(is_active) on public.teachers to m140_counselor_owner;
create policy m140_teacher_read on public.teachers for select to m140_counselor_owner using(true);
create policy m140_teacher_lock_only on public.teachers for update to m140_counselor_owner using(true) with check(false);

alter table public.students enable row level security;
grant select,update(is_active) on public.students to m140_counselor_owner;
create policy m140_student_read on public.students for select to m140_counselor_owner using(true);
create policy m140_student_lock_only on public.students for update to m140_counselor_owner using(true) with check(false);

alter table public.m082_master_epoch enable row level security;
grant select,update(revision) on public.m082_master_epoch to m140_counselor_owner;
create policy m140_epoch_read on public.m082_master_epoch for select to m140_counselor_owner using(true);
create policy m140_epoch_lock_only on public.m082_master_epoch for update to m140_counselor_owner using(true) with check(false);

revoke all on m140_counselor_private.control,m140_counselor_private.sessions,m140_counselor_private.grants,public.m140_counselor_write_audits from public,anon,authenticated,service_role;
grant select on public.m140_counselor_write_audits to service_role;
grant select on public.counselor_reports,public.m059_student_write_gates to m140_counselor_owner;
grant insert(student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan)
 on public.counselor_reports to m140_counselor_owner;
grant update(behavior_description,follow_up_plan,status,revision_note,version,updated_at)
 on public.counselor_reports to m140_counselor_owner;
grant update(revision,updated_at) on public.m059_student_write_gates to m140_counselor_owner;
grant insert(report_id,actor_role,actor_teacher_id,action,report_version) on public.counselor_report_events to m140_counselor_owner;
grant insert(request_id,actor_teacher_id,report_id,student_id,report_month,action,report_version,gate_revision)
 on public.m140_counselor_write_audits to m140_counselor_owner;
alter table public.m140_counselor_write_audits enable row level security;
create policy m140_report_read on public.counselor_reports for select to m140_counselor_owner using(true);
create policy m140_report_create on public.counselor_reports for insert to m140_counselor_owner with check(status='draft' and version=1);
create policy m140_report_update on public.counselor_reports for update to m140_counselor_owner
 using(status in ('draft','revision_requested')) with check(status in ('draft','submitted'));
create policy m140_gate_read on public.m059_student_write_gates for select to m140_counselor_owner using(true);
create policy m140_gate_update on public.m059_student_write_gates for update to m140_counselor_owner using(true) with check(true);
create policy m140_event_append on public.counselor_report_events for insert to m140_counselor_owner
 with check(actor_role='counselor' and actor_teacher_id is not null and action in ('created','edited','submitted'));
create policy m140_audit_append on public.m140_counselor_write_audits for insert to m140_counselor_owner with check(true);
grant create on schema m140_counselor_private to m140_counselor_owner;
set local role m140_counselor_owner;
create function m140_counselor_private.m140_guarded_counselor_write(
 p_session_digest text,p_action text,p_payload jsonb,p_request_id text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare
 v_teacher uuid;v_auth_epoch bigint;v_student uuid;v_month date;v_report_id uuid;
 v_expected integer;v_description text;v_plan text;v_keys text;v_open boolean;
 v_gate bigint;v_epoch bigint;v_event text;v_report public.counselor_reports%rowtype;
begin
 if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
  or p_action is null or p_action not in ('create','edit','submit')
  or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
  or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
 then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 select string_agg(k,',' order by k) into v_keys from jsonb_object_keys(p_payload) k;
 if v_keys is distinct from (case p_action when 'create' then 'behaviorDescription,followUpPlan,month,studentId'
  when 'edit' then 'behaviorDescription,expectedVersion,followUpPlan,reportId'
  else 'expectedVersion,reportId' end)
 then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 begin
  if p_action='create' then
   if jsonb_typeof(p_payload->'studentId') is distinct from 'string' or jsonb_typeof(p_payload->'month') is distinct from 'string'
    or p_payload->>'studentId' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    or p_payload->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])-01$' then raise exception 'M140_BAD_INPUT';end if;
   v_student:=(p_payload->>'studentId')::uuid;v_month:=(p_payload->>'month')::date;
  else
   if jsonb_typeof(p_payload->'reportId') is distinct from 'string'
    or p_payload->>'reportId' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    or jsonb_typeof(p_payload->'expectedVersion') is distinct from 'number'
    or p_payload->>'expectedVersion' !~ '^[1-9][0-9]{0,9}$' then raise exception 'M140_BAD_INPUT';end if;
   v_report_id:=(p_payload->>'reportId')::uuid;v_expected:=(p_payload->>'expectedVersion')::integer;
   if v_expected>=2147483647 then raise exception 'M140_BAD_INPUT';end if;
  end if;
  if p_action<>'submit' then
   if jsonb_typeof(p_payload->'behaviorDescription') is distinct from 'string' or jsonb_typeof(p_payload->'followUpPlan') is distinct from 'string' then raise exception 'M140_BAD_INPUT';end if;
   v_description:=btrim(p_payload->>'behaviorDescription');v_plan:=btrim(p_payload->>'followUpPlan');
   if char_length(v_description)>4000 or char_length(v_plan)>4000 then raise exception 'M140_BAD_INPUT';end if;
  end if;
 exception when others then return jsonb_build_object('success',false,'code','INVALID_INPUT');end;
 -- Independent maintenance row; close waits for admitted writes to finish.
 select writes_open into v_open from m140_counselor_private.control where singleton for share;
 if v_open is distinct from true then return jsonb_build_object('success',false,'code','COUNSELOR_WRITES_BLOCKED');end if;
 select teacher_id,auth_epoch into v_teacher,v_auth_epoch from m140_counselor_private.sessions
  where digest=p_session_digest and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 -- Resolve report to authoritative owner/student/month; immutable identity columns.
 if p_action<>'create' then
  select student_id,report_month into v_student,v_month from public.counselor_reports
   where id=v_report_id and counselor_teacher_id=v_teacher;
  if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 end if;
 perform 1 from m140_counselor_private.grants where teacher_id=v_teacher and student_id=v_student and report_month=v_month and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 -- Shared master epoch BEFORE teacher/student locks, then existing student gate.
 select revision into v_epoch from public.m082_master_epoch where id=1 for share;
 if not found then raise exception 'M140_MASTER_EPOCH_MISSING';end if;
 select revision into v_gate from public.m059_student_write_gates where student_id=v_student for update;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 perform 1 from public.teachers where id=v_teacher and is_active and m140_counselor_epoch=v_auth_epoch for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 perform 1 from public.students where id=v_student and is_active for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 -- Recheck lifetime after the potentially blocking student/master locks.
 if not exists(select 1 from m140_counselor_private.sessions where digest=p_session_digest and expires_at>clock_timestamp()) then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 if p_action='create' then
  insert into public.counselor_reports(student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan)
  values(v_student,v_teacher,v_month,v_description,v_plan) on conflict(student_id,report_month) do nothing returning * into v_report;
  if not found then return jsonb_build_object('success',false,'code','REPORT_ALREADY_EXISTS');end if;
  v_event:='created';
 else
  -- Locked student gate serializes the row transition; read immutable status
  -- before FOR UPDATE because the narrow RLS policy forbids locking verified/submitted.
  select * into v_report from public.counselor_reports where id=v_report_id and counselor_teacher_id=v_teacher and student_id=v_student and report_month=v_month;
  if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
  if v_report.version<>v_expected then return jsonb_build_object('success',false,'code','VERSION_CONFLICT');end if;
  if v_report.status not in ('draft','revision_requested') then return jsonb_build_object('success',false,'code','REPORT_LOCKED');end if;
  select * into v_report from public.counselor_reports where id=v_report_id and counselor_teacher_id=v_teacher and student_id=v_student and report_month=v_month for update;
  if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
  if v_report.version<>v_expected then return jsonb_build_object('success',false,'code','VERSION_CONFLICT');end if;
  if v_report.status not in ('draft','revision_requested') then return jsonb_build_object('success',false,'code','REPORT_LOCKED');end if;
  if p_action='edit' then
   update public.counselor_reports set behavior_description=v_description,follow_up_plan=v_plan,status='draft',revision_note='',version=version+1,updated_at=clock_timestamp()
    where id=v_report_id and version=v_expected returning * into strict v_report;
   v_event:='edited';
  else
   if btrim(v_report.behavior_description)='' or btrim(v_report.follow_up_plan)='' then return jsonb_build_object('success',false,'code','REQUIRED_NOTES_MISSING');end if;
   update public.counselor_reports set status='submitted',revision_note='',version=version+1,updated_at=clock_timestamp()
    where id=v_report_id and version=v_expected returning * into strict v_report;
   v_event:='submitted';
  end if;
 end if;
 update public.m059_student_write_gates set revision=revision+1,updated_at=clock_timestamp() where student_id=v_student returning revision into strict v_gate;
 insert into public.counselor_report_events(report_id,actor_role,actor_teacher_id,action,report_version)
  values(v_report.id,'counselor',v_teacher,v_event,v_report.version);
 -- A duplicate request audit ID rolls back source, gate and BOTH audits atomically.
 insert into public.m140_counselor_write_audits(request_id,actor_teacher_id,report_id,student_id,report_month,action,report_version,gate_revision)
  values(p_request_id,v_teacher,v_report.id,v_student,v_month,v_event,v_report.version,v_gate);
 return jsonb_build_object('success',true,'gateRevision',v_gate,'data',jsonb_build_object(
  'id',v_report.id,'studentId',v_student,'month',to_char(v_month,'YYYY-MM'),'status',v_report.status,'version',v_report.version,
  'behaviorDescription',v_report.behavior_description,'followUpPlan',v_report.follow_up_plan,'revisionNote',v_report.revision_note,'updatedAt',v_report.updated_at));
end;
$fn$;
reset role;
revoke create on schema m140_counselor_private from m140_counselor_owner;
create function public.m140_guarded_counselor_write(p_session_digest text,p_action text,p_payload jsonb,p_request_id text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m140_counselor_private.m140_guarded_counselor_write(p_session_digest,p_action,p_payload,p_request_id);
$fn$;
revoke all on function public.m140_guarded_counselor_write(text,text,jsonb,text),m140_counselor_private.m140_guarded_counselor_write(text,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.m140_guarded_counselor_write(text,text,jsonb,text),m140_counselor_private.m140_guarded_counselor_write(text,text,jsonb,text) to service_role;
do $check$
declare t text;r text;act text;f text;
begin
 foreach t in array array['public.counselor_reports','public.counselor_report_events','public.m140_counselor_write_audits','m140_counselor_private.control','m140_counselor_private.sessions','m140_counselor_private.grants'] loop
  foreach r in array array['service_role','anon','authenticated'] loop
   foreach act in array array['INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,act) then raise exception 'M140_RAW_COLUMN_GRANT: % % %',r,t,act;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M140_RAW_DML: % %',r,t;end if;
   if (r<>'service_role' or t like 'm140_counselor_private.%') and has_any_column_privilege(r,t,'SELECT') then raise exception 'M140_RAW_READ: % %',r,t;end if;
  end loop;
 end loop;
 foreach f in array array['public.counselor_write_report(uuid,text,jsonb)','public.admin_review_counselor_report(uuid,text,integer,text)'] loop
  if has_function_privilege('service_role',f,'EXECUTE') then raise exception 'M140_LEGACY_EXECUTE';end if;
 end loop;
 if not exists(select 1 from pg_roles where rolname='m140_counselor_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit)
  or pg_has_role('service_role','m140_counselor_owner','MEMBER')
  or has_schema_privilege('service_role','m140_counselor_private','CREATE')
  or has_schema_privilege('m140_counselor_owner','m140_counselor_private','CREATE')
  or has_column_privilege('m140_counselor_owner','public.counselor_reports','student_id','UPDATE')
  or has_column_privilege('m140_counselor_owner','public.counselor_reports','verified_at','UPDATE')
  or has_any_column_privilege('m140_counselor_owner','public.student_report_draft_archives','INSERT')
  or has_any_column_privilege('m140_counselor_owner','public.counselor_report_events','UPDATE')
  or has_any_column_privilege('m140_counselor_owner','public.m140_counselor_write_audits','UPDATE')
  or not exists(select 1 from pg_proc p join pg_roles o on o.oid=p.proowner where p.oid='m140_counselor_private.m140_guarded_counselor_write(text,text,jsonb,text)'::regprocedure and p.prosecdef and o.rolname='m140_counselor_owner')
  or exists(select 1 from pg_proc where oid='public.m140_guarded_counselor_write(text,text,jsonb,text)'::regprocedure and prosecdef)
  or has_function_privilege('anon','public.m140_guarded_counselor_write(text,text,jsonb,text)','EXECUTE')
  or has_function_privilege('authenticated','public.m140_guarded_counselor_write(text,text,jsonb,text)','EXECUTE')
 then raise exception 'M140_OWNER_BOUNDARY';end if;
end;
$check$;

-- Reviewed candidate section m141-counselor-session-lifecycle
create role m141_session_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create table m140_counselor_private.accounts(
 login text primary key check(login ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
 teacher_id uuid not null unique references public.teachers(id),
 password_hash text not null check(length(password_hash) between 100 and 200),
 enabled boolean not null default false
);
alter table m140_counselor_private.accounts enable row level security;
revoke all on m140_counselor_private.accounts from public,anon,authenticated,service_role;
grant usage on schema public,m140_counselor_private to m141_session_owner;
grant select on m140_counselor_private.accounts to m141_session_owner;
grant update(enabled) on m140_counselor_private.accounts to m141_session_owner;
create policy m141_account_read on m140_counselor_private.accounts for select to m141_session_owner using(true);
create policy m141_account_lock on m140_counselor_private.accounts for update to m141_session_owner using(true) with check(false);
grant select,insert,update(revoked_at) on m140_counselor_private.sessions to m141_session_owner;
create policy m141_sessions_read on m140_counselor_private.sessions for select to m141_session_owner using(true);
create policy m141_sessions_insert on m140_counselor_private.sessions for insert to m141_session_owner with check(revoked_at is null and expires_at<=clock_timestamp()+interval '4 hours');
create policy m141_sessions_revoke on m140_counselor_private.sessions for update to m141_session_owner using(true) with check(revoked_at is not null);
grant select,update(is_active) on public.teachers to m141_session_owner;
create policy m141_teachers_read on public.teachers for select to m141_session_owner using(true);
create policy m141_teachers_lock on public.teachers for update to m141_session_owner using(true) with check(false);
grant select,update(revision) on public.m082_master_epoch to m141_session_owner;
create policy m141_epoch_read on public.m082_master_epoch for select to m141_session_owner using(true);
create policy m141_epoch_lock on public.m082_master_epoch for update to m141_session_owner using(true) with check(false);
grant create on schema m140_counselor_private to m141_session_owner;
set local role m141_session_owner;
create function m140_counselor_private.account_revocation()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
begin
 update m140_counselor_private.sessions set revoked_at=clock_timestamp()
 where teacher_id=old.teacher_id and revoked_at is null;
 if tg_op='DELETE' then return old;end if;
 return new;
end;
$fn$;
create function m140_counselor_private.m141_session(p_action text,p_login text,p_hash text,p_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare a m140_counselor_private.accounts%rowtype;e bigint;expiry timestamptz;
begin
 if p_action='revoke' then
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return null;end if;
  update m140_counselor_private.sessions set revoked_at=coalesce(revoked_at,clock_timestamp()) where digest=p_digest;
  return jsonb_build_object('revoked',true);
 end if;
 if p_action is null or p_action not in ('lookup','issue') or p_login is null or p_login !~ '^[a-z0-9][a-z0-9._-]{2,63}$' then return null;end if;
 select * into a from m140_counselor_private.accounts where login=p_login and enabled for share;
 if not found then return null;end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 select m140_counselor_epoch into e from public.teachers where id=a.teacher_id and is_active for share;
 if not found then return null;end if;
 if p_action='lookup' then return jsonb_build_object('passwordHash',a.password_hash);end if;
 if p_hash is distinct from a.password_hash or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return null;end if;
 expiry:=clock_timestamp()+interval '4 hours';
 insert into m140_counselor_private.sessions(digest,teacher_id,auth_epoch,expires_at) values(p_digest,a.teacher_id,e,expiry);
 return jsonb_build_object('issued',true,'expiresAt',expiry);
end;
$fn$;
reset role;
revoke create on schema m140_counselor_private from m141_session_owner;
create trigger m141_account_revoke after update or delete on m140_counselor_private.accounts for each row execute function m140_counselor_private.account_revocation();
revoke all on function m140_counselor_private.account_revocation() from public,anon,authenticated,service_role;
grant create on schema m140_counselor_private to m140_counselor_owner;
set local role m140_counselor_owner;
create function m140_counselor_private.m141_read(p_digest text,p_action text,p_month date,p_student uuid,p_cursor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare s m140_counselor_private.sessions%rowtype;g record;r public.counselor_reports%rowtype;
 rows jsonb:='[]'::jsonb;student_name text;last_id uuid;count_rows integer:=0;locked_students uuid[];
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','list','detail') then return null;end if;
 select * into s from m140_counselor_private.sessions where digest=p_digest and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then return null;end if;
 if p_action<>'bootstrap' then
  if p_month is null or p_month<>date_trunc('month',p_month)::date or (p_action='detail' and p_student is null) then return null;end if;
  -- Lock exact grants before master epoch/gates, in deterministic student order.
  select array_agg(locked.student_id order by locked.student_id) into locked_students from (
   select student_id from m140_counselor_private.grants where teacher_id=s.teacher_id and report_month=p_month and enabled
   and (p_action<>'detail' or student_id=p_student) and (p_cursor is null or student_id>p_cursor)
   order by student_id limit 50 for share) locked;
 end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 -- Bootstrap has no data scope and never grants access to students or reports.
 if p_action='bootstrap' then
  perform 1 from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch for share;
  if not found or s.expires_at<=clock_timestamp() then return null;end if;
  return jsonb_build_object('authenticated',true);
 end if;
 for g in select unnest(locked_students) as student_id
 loop
  last_id:=g.student_id;count_rows:=count_rows+1;
  perform 1 from public.m059_student_write_gates where student_id=g.student_id for share;
  if not found then continue;end if;
  perform 1 from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch for share;
  if not found then return null;end if;
  select name into student_name from public.students where id=g.student_id and is_active for share;
  if not found then continue;end if;
  select * into r from public.counselor_reports where student_id=g.student_id and report_month=p_month and counselor_teacher_id=s.teacher_id;
  rows:=rows||jsonb_build_array(jsonb_build_object('studentId',g.student_id,'name',student_name,'month',to_char(p_month,'YYYY-MM'),'report',
   case when r.id is null then null else jsonb_build_object('id',r.id,'studentId',r.student_id,'month',to_char(r.report_month,'YYYY-MM'),
   'status',r.status,'version',r.version,'behaviorDescription',r.behavior_description,'followUpPlan',r.follow_up_plan,'revisionNote',r.revision_note,'updatedAt',r.updated_at) end));
 end loop;
 -- Deny expired sessions even if expiry elapsed during a lock wait.
 if s.expires_at<=clock_timestamp() then return null;end if;
 perform 1 from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch for share;
 if not found then return null;end if;
 if p_action='detail' and jsonb_array_length(rows)<>1 then return null;end if;
 return jsonb_build_object('rows',rows,'nextCursor',case when count_rows=50 then last_id else null end);
end;
$fn$;
reset role;
revoke create on schema m140_counselor_private from m140_counselor_owner;
create function public.m141_session(p_action text,p_login text,p_hash text,p_digest text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m140_counselor_private.m141_session(p_action,p_login,p_hash,p_digest); $fn$;
create function public.m141_read(p_digest text,p_action text,p_month date,p_student uuid,p_cursor uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m140_counselor_private.m141_read(p_digest,p_action,p_month,p_student,p_cursor); $fn$;
revoke all on function public.m141_session(text,text,text,text),m140_counselor_private.m141_session(text,text,text,text),public.m141_read(text,text,date,uuid,uuid),m140_counselor_private.m141_read(text,text,date,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m141_session(text,text,text,text),m140_counselor_private.m141_session(text,text,text,text),public.m141_read(text,text,date,uuid,uuid),m140_counselor_private.m141_read(text,text,date,uuid,uuid) to service_role;
do $check$
declare r text;f text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_any_column_privilege(r,'m140_counselor_private.accounts','SELECT') or has_any_column_privilege(r,'m140_counselor_private.accounts','INSERT') or has_any_column_privilege(r,'m140_counselor_private.accounts','UPDATE')
   or has_table_privilege(r,'m140_counselor_private.accounts','DELETE') or has_table_privilege(r,'m140_counselor_private.accounts','TRUNCATE')
   or has_any_column_privilege(r,'m140_counselor_private.sessions','INSERT') or has_any_column_privilege(r,'m140_counselor_private.sessions','UPDATE')
   or pg_has_role(r,'m141_session_owner','MEMBER') then raise exception 'M141_RAW_PRIVILEGE';end if;
 end loop;
 if not exists(select 1 from pg_roles where rolname='m141_session_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit)
  or has_schema_privilege('m141_session_owner','m140_counselor_private','CREATE')
  or has_any_column_privilege('m141_session_owner','public.counselor_reports','INSERT') then raise exception 'M141_OWNER_BOUNDARY';end if;
 foreach f in array array['public.m141_session(text,text,text,text)','public.m141_read(text,text,date,uuid,uuid)'] loop
  if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') then raise exception 'M141_BROWSER_EXECUTE';end if;
 end loop;
end;
$check$;

-- Reviewed candidate section m142-counselor-administration
create role m142_counselor_admin_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create table m140_counselor_private.admin_control(singleton boolean primary key check(singleton),enabled boolean not null default false);
insert into m140_counselor_private.admin_control values(true,false);
create table m140_counselor_private.admin_scopes(
 staff_id uuid not null references m042_audit_prototype.staff_identities(id),
 teacher_id uuid not null references public.teachers(id),
 enabled boolean not null default false, primary key(staff_id,teacher_id)
);
alter table m140_counselor_private.accounts add column admin_revision integer not null default 0 check(admin_revision>=0);
alter table m140_counselor_private.grants add column admin_revision integer not null default 0 check(admin_revision>=0);
create table public.m142_counselor_admin_audits(
 request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
 actor_id uuid not null references m042_audit_prototype.staff_identities(id),
 teacher_id uuid not null references public.teachers(id),
 student_id uuid references public.students(id),report_month date,
 action text not null check(action in ('provision','reset','status','grant')),
 previous_revision integer not null,new_revision integer not null,
 previous_enabled boolean,new_enabled boolean not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table m140_counselor_private.admin_control enable row level security;
alter table m140_counselor_private.admin_scopes enable row level security;
alter table public.m142_counselor_admin_audits enable row level security;
revoke all on m140_counselor_private.admin_control,m140_counselor_private.admin_scopes,public.m142_counselor_admin_audits from public,anon,authenticated,service_role;
grant usage on schema public,m042_audit_prototype,m140_counselor_private to m142_counselor_admin_owner;
grant select on public.m142_counselor_admin_audits to service_role;
grant insert(request_id,actor_id,teacher_id,student_id,report_month,action,previous_revision,new_revision,previous_enabled,new_enabled)
 on public.m142_counselor_admin_audits to m142_counselor_admin_owner;
create policy m142_audit_append on public.m142_counselor_admin_audits for insert to m142_counselor_admin_owner with check(true);
grant select,update(enabled) on m140_counselor_private.admin_control,m140_counselor_private.admin_scopes to m142_counselor_admin_owner;
create policy m142_control_read on m140_counselor_private.admin_control for select to m142_counselor_admin_owner using(true);
create policy m142_control_lock on m140_counselor_private.admin_control for update to m142_counselor_admin_owner using(true) with check(false);
create policy m142_scope_read on m140_counselor_private.admin_scopes for select to m142_counselor_admin_owner using(true);
create policy m142_scope_lock on m140_counselor_private.admin_scopes for update to m142_counselor_admin_owner using(true) with check(false);
grant select,update(revoked_at) on public.m047_staff_sessions to m142_counselor_admin_owner;
create policy m142_staff_session_read on public.m047_staff_sessions for select to m142_counselor_admin_owner using(true);
create policy m142_staff_session_lock on public.m047_staff_sessions for update to m142_counselor_admin_owner using(true) with check(false);
grant select(id,active,role,m047_auth_epoch),update(active) on m042_audit_prototype.staff_identities to m142_counselor_admin_owner;
create policy m142_staff_read on m042_audit_prototype.staff_identities for select to m142_counselor_admin_owner using(true);
create policy m142_staff_lock on m042_audit_prototype.staff_identities for update to m142_counselor_admin_owner using(true) with check(false);
grant select,update(grant_kind) on public.m049_staff_student_scopes to m142_counselor_admin_owner;
create policy m142_student_scope_read on public.m049_staff_student_scopes for select to m142_counselor_admin_owner using(true);
create policy m142_student_scope_lock on public.m049_staff_student_scopes for update to m142_counselor_admin_owner using(true) with check(false);
grant select(id,is_active),update(is_active) on public.teachers,public.students to m142_counselor_admin_owner;
create policy m142_teacher_read on public.teachers for select to m142_counselor_admin_owner using(true);
create policy m142_teacher_lock on public.teachers for update to m142_counselor_admin_owner using(true) with check(false);
create policy m142_student_read on public.students for select to m142_counselor_admin_owner using(true);
create policy m142_student_lock on public.students for update to m142_counselor_admin_owner using(true) with check(false);
grant select(login,teacher_id,enabled,admin_revision),insert(login,teacher_id,password_hash,enabled),update(password_hash,enabled,admin_revision)
 on m140_counselor_private.accounts to m142_counselor_admin_owner;
create policy m142_account_read on m140_counselor_private.accounts for select to m142_counselor_admin_owner using(true);
create policy m142_account_create on m140_counselor_private.accounts for insert to m142_counselor_admin_owner with check(not enabled);
create policy m142_account_update on m140_counselor_private.accounts for update to m142_counselor_admin_owner using(true) with check(true);
grant select,insert(teacher_id,student_id,report_month,enabled),update(enabled,admin_revision) on m140_counselor_private.grants to m142_counselor_admin_owner;
create policy m142_grant_read on m140_counselor_private.grants for select to m142_counselor_admin_owner using(true);
create policy m142_grant_create on m140_counselor_private.grants for insert to m142_counselor_admin_owner with check(enabled);
create policy m142_grant_update on m140_counselor_private.grants for update to m142_counselor_admin_owner using(true) with check(true);
grant create on schema m140_counselor_private to m142_counselor_admin_owner;
set local role m142_counselor_admin_owner;
create function m140_counselor_private.m142_admin(
 p_digest text,p_action text,p_teacher uuid,p_student uuid,p_month date,p_login text,p_hash text,p_enabled boolean,p_expected integer,p_request text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid; account_login text; account_enabled boolean; account_rev integer;
 old_enabled boolean; old_rev integer; new_enabled boolean; new_rev integer;
 denied jsonb:=jsonb_build_object('success',false,'code','ADMIN_SCOPE_DENIED');
 invalid jsonb:=jsonb_build_object('success',false,'code','INVALID_INPUT');
 stale jsonb:=jsonb_build_object('success',false,'code','STALE_REVISION');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('provision','reset','status','grant','read_account','read_grant') or p_teacher is null then return invalid;end if;
 if p_action in ('grant','read_grant') then
  if p_student is null or p_month is null or p_month<>date_trunc('month',p_month)::date then return invalid;end if;
 elsif p_student is not null or p_month is not null then return invalid;end if;
 if p_action in ('read_account','read_grant') then
  if p_login is not null or p_hash is not null or p_enabled is not null or p_expected is not null or p_request is not null then return invalid;end if;
 else
  if p_expected is null or p_expected not between -1 and 2147483646 or p_request is null or p_request !~ '^[A-Za-z0-9._-]{8,80}$' then return invalid;end if;
  if p_action in ('provision','reset') then
   if p_hash is null or p_hash !~ '^scrypt-v1:16384:8:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$' or p_enabled is not null then return invalid;end if;
   if p_action='provision' and (p_login is null or p_login !~ '^[a-z0-9][a-z0-9._-]{2,63}$' or p_expected<>-1) then return invalid;end if;
   if p_action='reset' and p_login is not null then return invalid;end if;
  elsif p_login is not null or p_hash is not null or p_enabled is null then return invalid;end if;
 end if;
 perform 1 from m140_counselor_private.admin_control where singleton and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','ADMIN_BLOCKED');end if;
 select t.staff_id into actor from public.m047_staff_sessions t
 join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp()
 and s.active and s.role='academic_admin' and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
 for share of t,s;
 if actor is null then return denied;end if;
 perform 1 from m140_counselor_private.admin_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share;
 if not found then return denied;end if;
 if p_action in ('grant','read_grant') then
  perform 1 from public.m049_staff_student_scopes where staff_id=actor and student_id=p_student and grant_kind='manage' for share;
  if not found then return denied;end if;
 end if;
 -- Serialize absent account/grant creation for the same teacher; existing M-141
 -- account row and M-140 exact grant locks protect readers/writers and revocation.
 perform pg_advisory_xact_lock(hashtextextended('m142:'||p_teacher::text,0));
 select login,enabled,admin_revision into account_login,account_enabled,account_rev
 from m140_counselor_private.accounts where teacher_id=p_teacher for update;
 if p_action='read_account' then
  return jsonb_build_object('success',true,'teacherId',p_teacher,'login',account_login,'enabled',account_enabled,'revision',coalesce(account_rev,-1));
 end if;
 if p_action='provision' then
  if account_rev is not null then return stale;end if;
  perform 1 from public.teachers where id=p_teacher and is_active for share;
  if not found then return denied;end if;
  insert into m140_counselor_private.accounts(login,teacher_id,password_hash,enabled) values(p_login,p_teacher,p_hash,false);
  old_rev:=-1;new_rev:=0;new_enabled:=false;
 elsif account_rev is null then return denied;
 elsif p_action in ('grant','read_grant') then
  select enabled,admin_revision into old_enabled,old_rev from m140_counselor_private.grants
   where teacher_id=p_teacher and student_id=p_student and report_month=p_month for update;
  old_rev:=coalesce(old_rev,-1);
  if p_action='read_grant' then return jsonb_build_object('success',true,'teacherId',p_teacher,'studentId',p_student,'month',to_char(p_month,'YYYY-MM'),'enabled',old_enabled,'revision',old_rev);end if;
  if old_rev<>p_expected or old_enabled is not distinct from p_enabled then return stale;end if;
  if p_enabled then
   if not account_enabled then return denied;end if;
   perform 1 from public.teachers where id=p_teacher and is_active for share;
   if not found then return denied;end if;
   perform 1 from public.students where id=p_student and is_active for share;
   if not found then return denied;end if;
  end if;
  if old_rev=-1 then
   if not p_enabled then return stale;end if;
   insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled) values(p_teacher,p_student,p_month,true);
  else
   update m140_counselor_private.grants set enabled=p_enabled,admin_revision=old_rev+1
    where teacher_id=p_teacher and student_id=p_student and report_month=p_month;
  end if;
  new_enabled:=p_enabled;new_rev:=old_rev+1;
 else
  old_rev:=account_rev;old_enabled:=account_enabled;
  if old_rev<>p_expected then return stale;end if;
  if p_action='status' then
   if old_enabled=p_enabled then return stale;end if;
   if p_enabled then
    perform 1 from public.teachers where id=p_teacher and is_active for share;
    if not found then return denied;end if;
   end if;
   update m140_counselor_private.accounts set enabled=p_enabled,admin_revision=old_rev+1 where teacher_id=p_teacher;
   new_enabled:=p_enabled;
  else
   update m140_counselor_private.accounts set password_hash=p_hash,admin_revision=old_rev+1 where teacher_id=p_teacher;
   new_enabled:=old_enabled;
  end if;
  -- M-141 account trigger revokes all existing sessions in this transaction.
  new_rev:=old_rev+1;
 end if;
 insert into public.m142_counselor_admin_audits(request_id,actor_id,teacher_id,student_id,report_month,action,previous_revision,new_revision,previous_enabled,new_enabled)
 values(p_request,actor,p_teacher,p_student,p_month,p_action,old_rev,new_rev,old_enabled,new_enabled);
 return jsonb_build_object('success',true,'teacherId',p_teacher,'revision',new_rev,'enabled',new_enabled);
end;$fn$;
reset role;
revoke create on schema m140_counselor_private from m142_counselor_admin_owner;
create function public.m142_admin(p_digest text,p_action text,p_teacher uuid,p_student uuid,p_month date,p_login text,p_hash text,p_enabled boolean,p_expected integer,p_request text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m140_counselor_private.m142_admin(p_digest,p_action,p_teacher,p_student,p_month,p_login,p_hash,p_enabled,p_expected,p_request);
$fn$;
revoke all on function public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text),m140_counselor_private.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text),m140_counselor_private.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text) to service_role;
do $check$
begin
 if has_column_privilege('m142_counselor_admin_owner','m140_counselor_private.accounts','password_hash','SELECT')
 or has_any_column_privilege('m142_counselor_admin_owner','public.counselor_reports','UPDATE')
 or has_any_column_privilege('service_role','m140_counselor_private.accounts','UPDATE')
 or has_any_column_privilege('service_role','m140_counselor_private.grants','UPDATE')
 or has_function_privilege('anon','public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text)','EXECUTE')
 or has_function_privilege('authenticated','public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text)','EXECUTE')
 then raise exception 'M142_PRIVILEGE_DRIFT';end if;
end;$check$;

-- Reviewed candidate section m142-counselor-administration-navigation
grant select(name) on public.teachers,public.students to m142_counselor_admin_owner;
grant create on schema m140_counselor_private to m142_counselor_admin_owner;
set local role m142_counselor_admin_owner;
create function m140_counselor_private.m142_admin_navigation(p_digest text,p_action text,p_teacher uuid,p_cursor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid; item record; rows jsonb:='[]'::jsonb; last_id uuid; n integer:=0;
 denied jsonb:=jsonb_build_object('success',false,'code','ADMIN_SCOPE_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','teachers','students')
 or ((p_action='students') is distinct from (p_teacher is not null))
 or (p_action='bootstrap' and p_cursor is not null) then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 perform 1 from m140_counselor_private.admin_control where singleton and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','ADMIN_BLOCKED');end if;
 select t.staff_id into actor from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp()
 and s.active and s.role='academic_admin' and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch for share of t,s;
 if actor is null then return denied;end if;
 if p_action='bootstrap' then
  perform 1 from m140_counselor_private.admin_scopes where staff_id=actor and enabled order by teacher_id limit 1 for share;
  if not found then return denied;end if;
  return jsonb_build_object('success',true,'role','academic_admin');
 elsif p_action='teachers' then
  for item in select t.id,t.name,t.is_active from m140_counselor_private.admin_scopes g join public.teachers t on t.id=g.teacher_id
   where g.staff_id=actor and g.enabled and (p_cursor is null or t.id>p_cursor) order by t.id limit 50 for share of g,t
  loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
 else
  perform 1 from m140_counselor_private.admin_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share;
  if not found then return denied;end if;
  for item in select s.id,s.name,s.is_active from public.m049_staff_student_scopes g join public.students s on s.id=g.student_id
   where g.staff_id=actor and g.grant_kind='manage' and (p_cursor is null or s.id>p_cursor) order by s.id limit 50 for share of g,s
  loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
 end if;
 if not exists(select 1 from public.m047_staff_sessions where session_digest=p_digest and expires_at>clock_timestamp()) then return denied;end if;
 return jsonb_build_object('success',true,'rows',rows,'nextCursor',case when n=50 then last_id else null end);
end;$fn$;
reset role;
revoke create on schema m140_counselor_private from m142_counselor_admin_owner;
create function public.m142_admin_navigation(p_digest text,p_action text,p_teacher uuid,p_cursor uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m140_counselor_private.m142_admin_navigation(p_digest,p_action,p_teacher,p_cursor);
$fn$;
revoke all on function public.m142_admin_navigation(text,text,uuid,uuid),m140_counselor_private.m142_admin_navigation(text,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m142_admin_navigation(text,text,uuid,uuid),m140_counselor_private.m142_admin_navigation(text,text,uuid,uuid) to service_role;
