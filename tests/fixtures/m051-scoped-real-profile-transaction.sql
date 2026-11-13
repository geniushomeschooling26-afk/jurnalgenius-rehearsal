-- M-051 CI-ONLY integration candidate against real academic profile
-- table/function, with SYNTHETIC students. NOT A SUPABASE MIGRATION.
-- Existing live HTTP handlers are NOT changed to call these RPCs.
begin;
create table public.m051_profile_write_receipts (
  request_id text primary key check (request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  expected_version integer not null check (expected_version>=0),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  result_version integer check (result_version>=1),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m051_profile_write_receipts enable row level security;
revoke all on public.m051_profile_write_receipts from public,anon,authenticated;
grant select,insert,update(result_version)
  on public.m051_profile_write_receipts to service_role;

-- Stage a candidate wrapper around the EXISTING public profile-write RPC.
-- The original function remains untouched for regression verification.
create function public.m051_save_scoped_profile_candidate(
  p_session_digest text,p_student_id uuid,p_request_id text,
  p_expected_version integer,p_data jsonb
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_actor uuid;
  v_fingerprint text;
  v_inserted boolean;
  v_prior public.m051_profile_write_receipts%rowtype;
  v_saved jsonb;
  v_version integer;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_expected_version is null or p_expected_version<0
    or p_data is null or jsonb_typeof(p_data)<>'object'
    or octet_length(p_data::text)>8192
  then return null;end if;

  -- All authorization IN THIS transaction: session, staff record,
  -- and student manage grant stay row-locked until commit.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g on g.staff_id=s.id
    and g.student_id=p_student_id
  join public.students student on student.id=g.student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then return null;end if;

  -- Built-in sha256; do NOT persist actual guardian/profile text
  -- in the receipt. jsonb::text normalizes key order.
  v_fingerprint:=encode(sha256(convert_to(p_data::text,'UTF8')),'hex');
  insert into public.m051_profile_write_receipts
    (request_id,actor_id,student_id,expected_version,payload_sha256)
  values (p_request_id,v_actor,p_student_id,p_expected_version,v_fingerprint)
  on conflict(request_id) do nothing returning true into v_inserted;

  if not coalesce(v_inserted,false) then
    select * into v_prior from public.m051_profile_write_receipts
    where request_id=p_request_id for share;
    if not found or v_prior.actor_id<>v_actor
      or v_prior.student_id<>p_student_id
      or v_prior.expected_version<>p_expected_version
      or v_prior.payload_sha256<>v_fingerprint
      or v_prior.result_version is null
    then raise exception 'M051_REQUEST_REPLAY_CONFLICT' using errcode='23505';
    end if;
    return jsonb_build_object('success',true,'studentId',p_student_id,
      'version',v_prior.result_version,'status','reused');
  end if;

  -- Calls the REAL existing academic profile write, retaining validation,
  -- compare-and-set versioning and table constraints.
  v_saved:=public.admin_save_student_academic_profile(
    p_student_id,p_expected_version,p_data);
  if v_saved is null or v_saved->>'success'<>'true'
    or (v_saved->>'version') !~ '^[1-9][0-9]*$'
  then raise exception 'M051_PROFILE_SAVE_NOT_COMMITTED'
    using errcode='23514';end if;
  v_version:=(v_saved->>'version')::integer;

  -- Audit failure cancels profile change AND receipt.
  insert into m042_audit_prototype.academic_action_events
    (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
  values (v_actor,p_request_id,substring(p_session_digest,1,24),
    'academic_profile_save','success','student_profile',p_student_id);

  update public.m051_profile_write_receipts
  set result_version=v_version where request_id=p_request_id;

  return jsonb_build_object('success',true,'studentId',p_student_id,
    'version',v_version,'status','created');
end;
$fn$;
revoke all on function public.m051_save_scoped_profile_candidate(
  text,uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.m051_save_scoped_profile_candidate(
  text,uuid,text,integer,jsonb) to service_role;
commit;
