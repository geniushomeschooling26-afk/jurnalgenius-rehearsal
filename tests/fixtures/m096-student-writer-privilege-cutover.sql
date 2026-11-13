-- M-096 CI-ONLY: narrow student UPDATE privilege cutover in disposable Docker.
-- NEVER INSTALL in school Supabase. No production identity or browser route.
-- The SECURITY DEFINER owner is Docker test postgres superuser, NOT a
-- minimally privileged real-world writer. Scope: student UPDATE only.
begin;

-- All earlier M-077..M-094 HTTP tests run BEFORE this restriction.
-- Demonstrates that the direct PostgREST service_role PATCH used by M-080
-- is denied once the table UPDATE grant is removed in this TEST database.
revoke update on table public.students from service_role;

-- A new synthetic admin session with the latest auth_epoch, after M-094
-- revoked E and F. M-047 requires a hexadecimal SHA-like digest:
-- use '9' (valid hex), not 'g' (invalid hex). Fail the SQL install if
-- issuance fails rather than silently running HTTP tests with no session.
-- This is NOT a browser/customer session or production credential.
do $m096$
begin
  if not public.m047_issue_staff_session(
    repeat('9',64), '47000000-0000-4000-8000-000000000001'::uuid
  ) then
    raise exception 'M096_SYNTHETIC_SESSION_ISSUANCE_FAILED' using errcode='23514';
  end if;
end;
$m096$;

create table public.m096_student_write_audits (
  request_id text primary key
    check (request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null
    references m042_audit_prototype.staff_identities(id),
  student_id uuid not null references public.students(id),
  previous_name text not null,
  new_name text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m096_student_write_audits enable row level security;
revoke all on public.m096_student_write_audits
  from public,anon,authenticated,service_role;
grant select on public.m096_student_write_audits to service_role;

create function public.m096_guarded_student_rename(
  p_session_digest text,p_student_id uuid,
  p_new_name text,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_actor uuid;
  v_old text;
  v_epoch bigint;
  v_revision bigint;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_new_name is null or p_new_name !~ '^M096_[A-Z_]+$'
  then return jsonb_build_object('success',false,'code','INVALID_INPUT'); end if;

  -- Authorization and role/scope revocation locks stay held until commit.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g on g.staff_id=t.staff_id
    and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;

  -- M-081 lock ordering: shared master epoch before per-student gate.
  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;
  perform public.m059_take_student_gate(p_student_id);
  select name into strict v_old from public.students
    where id=p_student_id for update;
  update public.students
    set name=p_new_name,updated_at=clock_timestamp()
    where id=p_student_id;

  update public.m059_student_write_gates
    set revision=revision+1,updated_at=clock_timestamp()
    where student_id=p_student_id returning revision into strict v_revision;

  -- Synthetic append-only actor audit. Unique request_id failure must roll
  -- back both student name and gate revision in this one transaction.
  insert into public.m096_student_write_audits(
    request_id,actor_id,student_id,previous_name,new_name
  ) values(p_request_id,v_actor,p_student_id,v_old,p_new_name);

  return jsonb_build_object(
    'success',true,'studentId',p_student_id,'previousName',v_old,
    'name',p_new_name,'gateRevision',v_revision,'masterEpoch',v_epoch
  );
end;
$fn$;
revoke all on function public.m096_guarded_student_rename(text,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.m096_guarded_student_rename(text,uuid,text,text)
  to service_role;
commit;
notify pgrst, 'reload schema';
