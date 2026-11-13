-- M-052 CI-ONLY candidate for the EXISTING student_monthly_attitudes table
-- and admin_save_monthly_attitudes() RPC. NOT A SUPABASE MIGRATION.
-- Applied only to disposable GitHub Actions PostgreSQL with fake students.
begin;

create table public.m052_attitude_write_receipts (
  request_id text primary key check (request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  report_month date not null check (report_month=date_trunc('month',report_month)::date),
  expected_version integer not null check (expected_version>=0),
  payload_mac text not null check (payload_mac ~ '^[a-f0-9]{64}$'),
  result_version integer check (result_version>=1),
  attitude_id uuid references public.student_monthly_attitudes(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m052_attitude_write_receipts enable row level security;
revoke all on public.m052_attitude_write_receipts from public,anon,authenticated;
grant select,insert,update(result_version,attitude_id)
  on public.m052_attitude_write_receipts to service_role;

-- Server supplies an HMAC-SHA256 of the canonical, validated request
-- (student, month, expected version and all grades) using a separate secret.
-- Only an AUTHORIZED SERVICE may call this RPC: database comparison guards
-- identical retries but it cannot independently prove the HMAC key.
create function public.m052_save_scoped_attitudes_candidate(
  p_session_digest text,p_student_id uuid,p_month date,
  p_request_id text,p_expected_version integer,p_grades jsonb,
  p_payload_mac text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_actor uuid;
  v_new boolean;
  v_prior public.m052_attitude_write_receipts%rowtype;
  v_saved jsonb;
  v_version integer;
  v_target_id uuid;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_month is null or p_month<>date_trunc('month',p_month)::date
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_expected_version is null or p_expected_version<0
    or p_grades is null or jsonb_typeof(p_grades)<>'object'
    or octet_length(p_grades::text)>2048
    or p_payload_mac is null or p_payload_mac !~ '^[a-f0-9]{64}$'
  then return null; end if;

  -- Authorize the CURRENT individual staff + student grant within the SAME
  -- transaction as the write, then lock session, identity and grant.
  -- Concurrent revocation or downgrade must commit before this can proceed.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g on g.staff_id=s.id
    and g.student_id=p_student_id
  join public.students st on st.id=g.student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin' and s.role=t.issued_role
    and s.m047_auth_epoch=t.auth_epoch and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then return null; end if;

  -- Unique claim serializes concurrent retries. A different target/month,
  -- revision, actor or payload cannot reuse the same idempotency key.
  insert into public.m052_attitude_write_receipts (
    request_id,actor_id,student_id,report_month,expected_version,payload_mac
  ) values (
    p_request_id,v_actor,p_student_id,p_month,p_expected_version,p_payload_mac
  ) on conflict (request_id) do nothing returning true into v_new;

  if not coalesce(v_new,false) then
    select * into v_prior from public.m052_attitude_write_receipts
    where request_id=p_request_id for share;
    if not found or v_prior.actor_id<>v_actor
      or v_prior.student_id<>p_student_id or v_prior.report_month<>p_month
      or v_prior.expected_version<>p_expected_version
      or v_prior.payload_mac<>p_payload_mac or v_prior.result_version is null
      or v_prior.attitude_id is null
    then raise exception 'M052_REQUEST_REPLAY_CONFLICT' using errcode='23505';
    end if;
    return jsonb_build_object('success',true,'studentId',p_student_id,
      'month',to_char(p_month,'YYYY-MM'),'version',v_prior.result_version,
      'status','reused');
  end if;

  -- The EXISTING academic write RPC owns its field/grade validation,
  -- optimistic version compare, row uniqueness, and update semantics.
  v_saved:=public.admin_save_monthly_attitudes(
    p_student_id,p_month,p_expected_version,p_grades);
  if v_saved is null or v_saved->>'success'<>'true'
    or (v_saved->>'version') !~ '^[1-9][0-9]*$'
  then raise exception 'M052_ATTITUDE_SAVE_NOT_COMMITTED' using errcode='23514';
  end if;
  v_version:=(v_saved->>'version')::integer;
  select id into v_target_id from public.student_monthly_attitudes
    where student_id=p_student_id and report_month=p_month
      and version=v_version;
  if v_target_id is null then
    raise exception 'M052_ATTITUDE_TARGET_NOT_FOUND' using errcode='23514';
  end if;

  -- Event must target the ACTUAL monthly attitude row UUID (NOT the student
  -- ID) so a monthly report history can be attributed unambiguously.
  -- If this audit insert fails, the genuine attitude row update and receipt
  -- creation both roll back in the same PostgreSQL transaction.
  insert into m042_audit_prototype.academic_action_events
    (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
  values(v_actor,p_request_id,substring(p_session_digest,1,24),
    'academic_attitudes_save','success','student_attitudes',v_target_id);

  update public.m052_attitude_write_receipts
  set result_version=v_version,attitude_id=v_target_id
  where request_id=p_request_id;

  return jsonb_build_object('success',true,'studentId',p_student_id,
    'month',to_char(p_month,'YYYY-MM'),'version',v_version,
    'status','created');
end;
$fn$;

revoke all on function public.m052_save_scoped_attitudes_candidate(
  text,uuid,date,text,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.m052_save_scoped_attitudes_candidate(
  text,uuid,date,text,integer,jsonb,text) to service_role;
commit;
