-- M-042 ISOLATED CI PROTOTYPE, NOT A SUPABASE MIGRATION.
-- Explicitly applied ONLY to disposable PostgreSQL in counselor-security.yml.
-- No production/staging installation and no application route reads this schema.
begin;
create schema m042_audit_prototype;
revoke all on schema m042_audit_prototype from public, anon, authenticated;
grant usage on schema m042_audit_prototype to service_role;

-- Unique, opaque external subject supplied by a *future* verified per-person
-- identity provider. A shared admin password is not an individual subject.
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
grant select,insert,update on m042_audit_prototype.staff_identities to service_role;
-- Only controlled provisioning service may activate/deactivate an identity.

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
grant select,insert on m042_audit_prototype.academic_action_events to service_role;
-- Intentionally no UPDATE/DELETE to service_role or browser roles.

-- Check actor status at the moment of inserting the event. Even an opaque,
-- well-formed provider subject does not establish that the person is active.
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
grant execute on function m042_audit_prototype.validate_action_actor() to service_role;
create trigger m042_validate_action_actor
before insert on m042_audit_prototype.academic_action_events
for each row execute function m042_audit_prototype.validate_action_actor();

-- Defense-in-depth: even a future accidental UPDATE/DELETE grant cannot
-- silently change a recorded audit event. Schema owners can still alter
-- definitions; this is append-only, not cryptographically tamper-proof.
create function m042_audit_prototype.prevent_action_mutation()
returns trigger language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $$
begin
  raise exception 'M042_AUDIT_APPEND_ONLY' using errcode='23514';
end;
$$;
revoke all on function m042_audit_prototype.prevent_action_mutation() from public,anon,authenticated;
grant execute on function m042_audit_prototype.prevent_action_mutation() to service_role;
create trigger m042_prevent_action_mutation
before update or delete on m042_audit_prototype.academic_action_events
for each row execute function m042_audit_prototype.prevent_action_mutation();
commit;
