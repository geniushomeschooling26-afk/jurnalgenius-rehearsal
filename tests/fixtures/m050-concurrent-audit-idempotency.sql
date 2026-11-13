-- M-050 DISPOSABLE CI-ONLY optimistic concurrency + idempotency prototype.
-- NOT a Supabase migration. Requires M-042/M-047/M-049 synthetic fixtures.
begin;

create table public.m050_synthetic_save_requests (
  request_id text primary key check (request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null references public.students(id),
  expected_revision integer not null check (expected_revision>=1),
  note text not null check (char_length(note) between 1 and 2000),
  result_revision integer check (result_revision>=2),
  created_at timestamptz not null default clock_timestamp()
);
-- The request row is deliberately immutable after the initial revision commit.
-- Updating only result_revision within one DB transaction completes the claim.
alter table public.m050_synthetic_save_requests enable row level security;
revoke all on public.m050_synthetic_save_requests from public,anon,authenticated;
grant select,insert,update(result_revision) on public.m050_synthetic_save_requests to service_role;

create function public.m050_save_synthetic_note_once(
  p_session_digest text,p_student_id uuid,p_request_id text,
  p_expected_revision integer,p_note text
) returns jsonb
language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_actor uuid;
  v_new boolean;
  v_prior public.m050_synthetic_save_requests%rowtype;
  v_revision integer;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_expected_revision is null or p_expected_revision < 1
    or p_note is null or char_length(p_note) not between 1 and 2000
  then return null; end if;

  -- The proof of authorization is checked INSIDE this transaction, not in
  -- a separate earlier authorize() call. Row locks serialize revocation of
  -- sessions, staff deactivation/role changes, and student grant mutation.
  -- Consistent order with the M-049 predecessor: session, staff, grant.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g on g.staff_id=s.id
    and g.student_id=p_student_id
  join public.students st on st.id=g.student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then return null; end if;

  -- Unique claim serializes replays across independent PostgreSQL workers.
  -- ON CONFLICT waits for the first concurrent transaction to finish.
  insert into public.m050_synthetic_save_requests (
    request_id,actor_id,student_id,expected_revision,note
  ) values (
    p_request_id,v_actor,p_student_id,p_expected_revision,p_note
  ) on conflict(request_id) do nothing
  returning true into v_new;

  if not coalesce(v_new,false) then
    select * into v_prior from public.m050_synthetic_save_requests
    where request_id=p_request_id for share;
    if not found or v_prior.actor_id<>v_actor
      or v_prior.student_id<>p_student_id
      or v_prior.expected_revision<>p_expected_revision
      or v_prior.note<>p_note
      or v_prior.result_revision is null
    then
      raise exception 'M050_IDEMPOTENCY_KEY_REUSED_FOR_DIFFERENT_WRITE'
        using errcode='23505';
    end if;
    return jsonb_build_object('studentId',p_student_id,
      'revision',v_prior.result_revision,'status','reused');
  end if;

  -- Lock the concrete student note before checking its revision. Different
  -- request IDs racing with the same expected_revision cannot both succeed.
  select n.revision into v_revision
  from public.m049_synthetic_student_notes n
  where n.student_id=p_student_id for update;
  if v_revision is null then
    raise exception 'M050_NOTE_NOT_FOUND' using errcode='23514';
  end if;
  if v_revision<>p_expected_revision then
    raise exception 'M050_STALE_REVISION' using errcode='23514';
  end if;

  update public.m049_synthetic_student_notes n
  set note=p_note,revision=n.revision+1,changed_at=clock_timestamp()
  where n.student_id=p_student_id and n.revision=p_expected_revision
  returning n.revision into v_revision;
  if not found then
    raise exception 'M050_REVISION_COMPARE_FAILED' using errcode='23514';
  end if;

  -- Event and mutation are in one transaction. Any unique constraint,
  -- unavailable table, role revocation, or audit insertion failure rolls
  -- back BOTH the note and the one-use request claim.
  insert into m042_audit_prototype.academic_action_events (
    actor_id,request_id,login_ref,action,outcome,target_type,target_id
  ) values (
    v_actor,p_request_id,substring(p_session_digest,1,24),
    'academic_profile_save','success','student_profile',p_student_id
  );

  update public.m050_synthetic_save_requests
  set result_revision=v_revision where request_id=p_request_id;
  return jsonb_build_object('studentId',p_student_id,
    'revision',v_revision,'status','created');
end;
$fn$;

revoke all on function public.m050_save_synthetic_note_once(text,uuid,text,integer,text)
  from public,anon,authenticated;
grant execute on function public.m050_save_synthetic_note_once(text,uuid,text,integer,text)
  to service_role;
commit;
