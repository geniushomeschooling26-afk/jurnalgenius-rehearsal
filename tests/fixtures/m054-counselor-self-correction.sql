-- M-054 disposable GitHub Actions fixture ONLY.
-- Do not apply to a school, staging, or production database.
-- A submitted counselor report can be returned by its OWNER to draft for
-- correction, WITHOUT admin approval. Existing immutable archives remain.
begin;
-- Existing audit events stay intact. Extending this CHECK is prototype-only;
-- a reviewed production migration would be required before route activation.
alter table public.counselor_report_events
  drop constraint counselor_report_events_action_check;
alter table public.counselor_report_events
  add constraint counselor_report_events_action_check check (action in (
    'created','edited','submitted','revision_requested','verified',
    'reopened_for_correction'
  ));

create table public.m054_counselor_correction_receipts(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_teacher_id uuid not null references public.teachers(id) on delete restrict,
  report_id uuid not null references public.counselor_reports(id) on delete restrict,
  expected_version integer not null check(expected_version>0),
  result_version integer check(result_version>1),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m054_counselor_correction_receipts enable row level security;
revoke all on public.m054_counselor_correction_receipts from public,anon,authenticated;
grant select,insert,update(result_version)
  on public.m054_counselor_correction_receipts to service_role;

create function public.m054_reopen_submitted_counselor_candidate(
  p_actor_teacher_id uuid,p_report_id uuid,p_expected_version integer,
  p_request_id text
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_report public.counselor_reports%rowtype;
  v_prior public.m054_counselor_correction_receipts%rowtype;
  v_claimed boolean;
  v_result_version integer;
begin
  if p_actor_teacher_id is null or p_report_id is null
    or p_expected_version is null or p_expected_version<1
    or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  -- Keep teacher active check locked through commit to serialize deactivation.
  -- The caller's teacher identity MUST be derived server-side from a current,
  -- HttpOnly signed counselor session, never request JSON.
  perform 1 from public.teachers t
    where t.id=p_actor_teacher_id and t.is_active=true for share;
  if not found then
    return jsonb_build_object('success',false,'code','COUNSELOR_INACTIVE');
  end if;

  -- Lock concrete report, not only the student ID; authorization is based on
  -- report owner. Locks serialize two different requests using same version.
  select * into v_report from public.counselor_reports r
    where r.id=p_report_id and r.counselor_teacher_id=p_actor_teacher_id
    for update;
  if not found then
    return jsonb_build_object('success',false,'code','REPORT_NOT_FOUND');
  end if;

  -- Claim only one reopening, and verify the receipt for exact same actor,
  -- report and version. No PII or report text is held in receipt.
  insert into public.m054_counselor_correction_receipts(
    request_id,actor_teacher_id,report_id,expected_version
  ) values (p_request_id,p_actor_teacher_id,p_report_id,p_expected_version)
  on conflict(request_id) do nothing returning true into v_claimed;

  if not coalesce(v_claimed,false) then
    select * into v_prior from public.m054_counselor_correction_receipts
      where request_id=p_request_id for share;
    if not found or v_prior.actor_teacher_id<>p_actor_teacher_id
      or v_prior.report_id<>p_report_id
      or v_prior.expected_version<>p_expected_version
      or v_prior.result_version is null
    then raise exception 'M054_CORRECTION_REQUEST_ID_REUSED'
      using errcode='23505';end if;
    return jsonb_build_object('success',true,'status','reused',
      'reportId',p_report_id,'version',v_prior.result_version);
  end if;

  if v_report.version<>p_expected_version then
    raise exception 'M054_CORRECTION_VERSION_CONFLICT' using errcode='23514';
  end if;
  -- Verified historical records are immutable and cannot be silently
  -- reopened; their legacy approval status is preserved.
  if v_report.status<>'submitted' then
    raise exception 'M054_CORRECTION_NOT_SUBMITTED' using errcode='23514';
  end if;

  update public.counselor_reports r set
    status='draft',version=r.version+1,updated_at=clock_timestamp(),
    revision_note='',verified_at=null,verified_by=null
  where r.id=p_report_id and r.version=p_expected_version
    and r.status='submitted'
  returning r.version into v_result_version;
  if v_result_version is null then
    raise exception 'M054_CORRECTION_CAS_FAILED' using errcode='23514';
  end if;

  -- Failed audit => report status + request receipt roll back in ONE
  -- PostgreSQL transaction. Event is append-only using existing table.
  insert into public.counselor_report_events(
    report_id,actor_role,actor_teacher_id,action,report_version
  ) values(p_report_id,'counselor',p_actor_teacher_id,
    'reopened_for_correction',v_result_version);

  update public.m054_counselor_correction_receipts
    set result_version=v_result_version where request_id=p_request_id;

  return jsonb_build_object('success',true,'status','created',
    'reportId',p_report_id,'version',v_result_version);
end;
$fn$;

revoke all on function public.m054_reopen_submitted_counselor_candidate(
  uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.m054_reopen_submitted_counselor_candidate(
  uuid,uuid,integer,text) to service_role;
commit;
