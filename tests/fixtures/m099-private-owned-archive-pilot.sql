-- M-099 Docker-only pilot: a non-superuser, non-BYPASSRLS function owner
-- assembles a MINIMAL synthetic archive and actor audit in one DB transaction.
-- This is NOT a complete Jurnal Genius report snapshot.
-- MUST NEVER be installed in a school, staging or production Supabase database.
-- No app route uses this function. All objects are disposable.
begin;

create role m099_pilot_owner nologin nosuperuser nocreatedb nocreaterole
  noinherit nobypassrls;
create schema m099_archive_pilot authorization m099_pilot_owner;
revoke all on schema m099_archive_pilot from public,anon,authenticated;
grant usage on schema extensions to m099_pilot_owner;
grant execute on function extensions.digest(bytea,text) to m099_pilot_owner;

-- All pilot source, identity, grants, archive, and audit rows live in one
-- non-exposed private schema. The function owner has NO privilege on
-- public.students or actual draft_archive tables.
set local role m099_pilot_owner;

create table m099_archive_pilot.staff_sessions (
  session_digest text primary key check(session_digest ~ '^[a-f0-9]{64}$'),
  actor_id uuid not null,
  staff_role text not null check(staff_role in ('academic_admin','academic_auditor')),
  active boolean not null default true,
  auth_epoch bigint not null default 0
);
create table m099_archive_pilot.staff_scopes (
  actor_id uuid not null,
  student_id uuid not null,
  grant_kind text not null check(grant_kind in ('manage','read')),
  primary key(actor_id,student_id)
);
create table m099_archive_pilot.source_students (
  student_id uuid primary key,
  full_name text not null,
  revision bigint not null default 1
);
create table m099_archive_pilot.draft_proofs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null,
  report_month date not null,
  snapshot_data jsonb not null,
  snapshot_hash text not null check(snapshot_hash ~ '^[a-f0-9]{64}$'),
  unique(student_id,report_month,snapshot_hash)
);
create table m099_archive_pilot.actor_audits (
  id uuid primary key default gen_random_uuid(),
  request_id text not null unique,
  actor_id uuid not null,
  archive_id uuid not null references m099_archive_pilot.draft_proofs(id),
  outcome text not null check(outcome in ('success','reused'))
);

-- Owner is NOT superuser and NOT BYPASSRLS; FORCE RLS is intentional.
-- These permissive policies are ONLY for the owner's synthetic private data.
-- This is NOT an RLS policy for any school table or a release-ready pattern.
alter table m099_archive_pilot.staff_sessions enable row level security;
alter table m099_archive_pilot.staff_sessions force row level security;
alter table m099_archive_pilot.staff_scopes enable row level security;
alter table m099_archive_pilot.staff_scopes force row level security;
alter table m099_archive_pilot.source_students enable row level security;
alter table m099_archive_pilot.source_students force row level security;
alter table m099_archive_pilot.draft_proofs enable row level security;
alter table m099_archive_pilot.draft_proofs force row level security;
alter table m099_archive_pilot.actor_audits enable row level security;
alter table m099_archive_pilot.actor_audits force row level security;
create policy m099_owner_sessions on m099_archive_pilot.staff_sessions
  to m099_pilot_owner using(true) with check(true);
create policy m099_owner_scopes on m099_archive_pilot.staff_scopes
  to m099_pilot_owner using(true) with check(true);
create policy m099_owner_sources on m099_archive_pilot.source_students
  to m099_pilot_owner using(true) with check(true);
create policy m099_owner_drafts on m099_archive_pilot.draft_proofs
  to m099_pilot_owner using(true) with check(true);
create policy m099_owner_audits on m099_archive_pilot.actor_audits
  to m099_pilot_owner using(true) with check(true);

create function m099_archive_pilot.archive_student_source(
  p_session_digest text,p_student_id uuid,p_month date,
  p_request_id text,p_hold_ms integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_actor uuid;
  v_name text;
  v_revision bigint;
  v_snapshot jsonb;
  v_digest text;
  v_id uuid;
  v_audit uuid;
  v_status text:='created';
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null or p_month is null
    or extract(day from p_month)<>1
    or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_hold_ms is null or p_hold_ms<0 or p_hold_ms>2000
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;

  -- Locks on ONLY the synthetic session + exact grant; revocation waits.
  select s.actor_id into v_actor
    from m099_archive_pilot.staff_sessions s
    join m099_archive_pilot.staff_scopes g
      on g.actor_id=s.actor_id and g.student_id=p_student_id
    where s.session_digest=p_session_digest
      and s.active and s.staff_role='academic_admin'
      and g.grant_kind='manage'
    for share of s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;

  -- No global source-table SHARE lock, no client p_snapshot or p_hash.
  select full_name,revision into v_name,v_revision
    from m099_archive_pilot.source_students
    where student_id=p_student_id for share;
  if v_name is null then
    return jsonb_build_object('success',false,'code','SOURCE_NOT_FOUND');
  end if;
  if p_hold_ms>0 then perform pg_sleep(p_hold_ms/1000.0); end if;

  v_snapshot:=jsonb_build_object(
    'reportType','internal_preview','finalized',false,'issuable',false,
    'month',to_char(p_month,'YYYY-MM'),
    'student',jsonb_build_object('id',p_student_id,'name',v_name),
    'sourceRevision',v_revision);
  -- DB-owned pilot digest over PostgreSQL jsonb text. M-085 canonical byte
  -- parity with Node is UNRESOLVED; do not treat this as final hash format.
  v_digest:=encode(extensions.digest(
    convert_to(v_snapshot::text,'UTF8'),'sha256'),'hex');

  insert into m099_archive_pilot.draft_proofs
    (student_id,report_month,snapshot_data,snapshot_hash)
  values(p_student_id,p_month,v_snapshot,v_digest)
  on conflict(student_id,report_month,snapshot_hash) do nothing
  returning id into v_id;
  if v_id is null then
    select id into strict v_id from m099_archive_pilot.draft_proofs
    where student_id=p_student_id and report_month=p_month
      and snapshot_hash=v_digest;
    v_status:='reused';
  end if;
  insert into m099_archive_pilot.actor_audits
    (request_id,actor_id,archive_id,outcome)
  values(p_request_id,v_actor,v_id,
    case when v_status='created' then 'success' else 'reused' end)
  returning id into v_audit;
  return jsonb_build_object(
    'success',true,'status',v_status,'id',v_id,
    'studentId',p_student_id,'reportMonth',p_month,
    'snapshotHash',v_digest,'actorId',v_actor,'auditId',v_audit,
    'reportType','internal_preview','finalized',false,'issuable',false);
end;
$fn$;

create function m099_archive_pilot.inspect(
  p_student_id uuid,p_month date,p_request_id text
) returns jsonb language sql security definer
set search_path=pg_catalog,pg_temp as $fn$
  select jsonb_build_object(
    'archiveCount',(select count(*) from m099_archive_pilot.draft_proofs
      where student_id=p_student_id and report_month=p_month),
    'auditCount',(select count(*) from m099_archive_pilot.actor_audits
      where request_id=p_request_id),
    'storedName',(select a.snapshot_data #>> '{student,name}'
      from m099_archive_pilot.draft_proofs a
      where student_id=p_student_id and report_month=p_month
      order by a.id limit 1),
    'sourceName',(select full_name from m099_archive_pilot.source_students
      where student_id=p_student_id));
$fn$;

-- Deliberately privileged *test-only* revocation via the same limited owner.
create function m099_archive_pilot.revoke_test_session(p_digest text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
declare v_found boolean;
begin
  update m099_archive_pilot.staff_sessions set active=false
  where session_digest=p_digest and active returning true into v_found;
  return coalesce(v_found,false);
end;
$fn$;

reset role;

-- Test data is inserted by disposable Docker postgres, not a school staff user.
insert into m099_archive_pilot.staff_sessions
  (session_digest,actor_id,staff_role,auth_epoch) values
  (repeat('d',64),'47000000-0000-4000-8000-000000000001','academic_admin',1),
  (repeat('e',64),'47000000-0000-4000-8000-000000000002','academic_auditor',1);
insert into m099_archive_pilot.staff_scopes
  (actor_id,student_id,grant_kind) values
  ('47000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000071','manage'),
  ('47000000-0000-4000-8000-000000000002',
   '20000000-0000-4000-8000-000000000071','read');
insert into m099_archive_pilot.source_students
  (student_id,full_name,revision) values
  ('20000000-0000-4000-8000-000000000071','M099_SYNTHETIC_STUDENT',1),
  ('20000000-0000-4000-8000-000000000072','M099_OTHER_STUDENT',1);

-- This wrapper is SECURITY INVOKER and has NO definer privileges of postgres.
-- The only SECURITY DEFINER callable is in the private/non-exposed schema,
-- owned by a NOLOGIN non-superuser with NO real school-table permissions.
create function public.m099_pilot_archive(
  p_session_digest text,p_student_id uuid,p_month date,
  p_request_id text,p_hold_ms integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select m099_archive_pilot.archive_student_source(
    p_session_digest,p_student_id,p_month,p_request_id,p_hold_ms);
$fn$;
create function public.m099_pilot_inspect(
  p_student_id uuid,p_month date,p_request_id text
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select m099_archive_pilot.inspect(p_student_id,p_month,p_request_id);
$fn$;
create function public.m099_pilot_revoke(p_session_digest text)
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select m099_archive_pilot.revoke_test_session(p_session_digest);
$fn$;
create function public.m099_pilot_owner_permissions()
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select jsonb_build_object(
    'isSuperuser',(select rolsuper from pg_roles where rolname='m099_pilot_owner'),
    'bypassesRls',(select rolbypassrls from pg_roles where rolname='m099_pilot_owner'),
    'canLogin',(select rolcanlogin from pg_roles where rolname='m099_pilot_owner'),
    'functionOwner',(select pg_get_userbyid(p.proowner) from pg_proc p
      where p.oid='m099_archive_pilot.archive_student_source(text,uuid,date,text,integer)'::regprocedure),
    'functionIsDefiner',(select p.prosecdef from pg_proc p
      where p.oid='m099_archive_pilot.archive_student_source(text,uuid,date,text,integer)'::regprocedure),
    'canReadRealStudents',has_table_privilege(
      'm099_pilot_owner','public.students','SELECT'),
    'canWriteRealArchives',has_table_privilege(
      'm099_pilot_owner','public.student_report_draft_archives','INSERT'),
    'canWriteRealStudents',has_table_privilege(
      'm099_pilot_owner','public.students','UPDATE'));
$fn$;

-- No implicit PUBLIC function EXECUTE; private tables remain inaccessible.
revoke all on function m099_archive_pilot.archive_student_source(
  text,uuid,date,text,integer) from public,anon,authenticated;
revoke all on function m099_archive_pilot.inspect(uuid,date,text)
  from public,anon,authenticated;
revoke all on function m099_archive_pilot.revoke_test_session(text)
  from public,anon,authenticated;
revoke all on function public.m099_pilot_archive(text,uuid,date,text,integer)
  from public,anon,authenticated;
revoke all on function public.m099_pilot_inspect(uuid,date,text)
  from public,anon,authenticated;
revoke all on function public.m099_pilot_revoke(text)
  from public,anon,authenticated;
revoke all on function public.m099_pilot_owner_permissions()
  from public,anon,authenticated;
grant usage on schema m099_archive_pilot to service_role;
grant execute on function m099_archive_pilot.archive_student_source(
  text,uuid,date,text,integer) to service_role;
grant execute on function m099_archive_pilot.inspect(uuid,date,text)
  to service_role;
grant execute on function m099_archive_pilot.revoke_test_session(text)
  to service_role;
grant execute on function public.m099_pilot_archive(text,uuid,date,text,integer)
  to service_role;
grant execute on function public.m099_pilot_inspect(uuid,date,text)
  to service_role;
grant execute on function public.m099_pilot_revoke(text)
  to service_role;
grant execute on function public.m099_pilot_owner_permissions()
  to service_role;

commit;
notify pgrst,'reload schema';
