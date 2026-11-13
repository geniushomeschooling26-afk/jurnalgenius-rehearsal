-- M-101 CI-ONLY: academic profile + monthly attitudes source writer cutover
-- in disposable Docker, AFTER M-100. NEVER RUN on school Supabase.
-- Uses a postgres-owned SECURITY DEFINER ONLY AS A TEST CONTROL.
-- Production still requires narrowly-owned definer, active staff cookie,
-- coordinated real writers, reviewed RLS and rollback approval.
begin;

-- Both old direct REST and old invoker RPC writers must lose table writes.
-- Preserve existing service_role SELECT for exact synthetic readbacks.
revoke insert,update on public.student_academic_profiles,
  public.student_monthly_attitudes from service_role;

-- This test table is private to service_role SELECT; only definer inserts.
create table public.m101_academic_write_audits (
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null references public.students(id),
  kind text not null check(kind in ('profile','attitudes')),
  report_month date,
  version_after integer not null check(version_after>=1),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m101_academic_write_audits enable row level security;
revoke all on public.m101_academic_write_audits
  from public,anon,authenticated,service_role;
grant select on public.m101_academic_write_audits to service_role;

create function public.m101_guarded_academic_write(
  p_session_digest text,p_student_id uuid,p_kind text,p_month date,
  p_expected_version integer,p_payload jsonb,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m101$
declare
  v_actor uuid;
  v_epoch bigint;
  v_gate bigint;
  v_result jsonb;
  v_version integer;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_kind is null or p_kind not in ('profile','attitudes')
    or p_expected_version is null or p_expected_version < 0
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_payload is null or jsonb_typeof(p_payload)<>'object'
    or (p_kind='profile' and p_month is not null)
    or (p_kind='attitudes' and (p_month is null
      or p_month<>date_trunc('month',p_month)::date))
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;

  -- Hold all three revocable staff rows within the SAME write transaction.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g
    on g.staff_id=t.staff_id and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;

  -- Must lock BEFORE checking whether profile/attitude rows exist: a
  -- SELECT FOR UPDATE against a missing row cannot prevent phantom insert.
  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;
  perform public.m059_take_student_gate(p_student_id);

  -- The legacy RPCs remain unchanged and do CAS/shape validation.
  -- Invoked under this Docker-only definer, not callable directly by
  -- service_role after table revocation. Never use this owner in Production.
  if p_kind='profile' then
    v_result:=public.admin_save_student_academic_profile(
      p_student_id,p_expected_version,p_payload);
  else
    v_result:=public.admin_save_monthly_attitudes(
      p_student_id,p_month,p_expected_version,p_payload);
  end if;

  if v_result->'success' IS DISTINCT FROM 'true'::jsonb then
    return v_result; -- No gate revision or audit on invalid/CAS conflict.
  end if;
  v_version:=(v_result->>'version')::integer;
  update public.m059_student_write_gates
    set revision=revision+1,updated_at=clock_timestamp()
    where student_id=p_student_id
    returning revision into strict v_gate;

  -- A conflict in request_id must roll back the profile/attitude write
  -- and gate revision, not return a misleading success.
  insert into public.m101_academic_write_audits(
    request_id,actor_id,student_id,kind,report_month,version_after
  )values(p_request_id,v_actor,p_student_id,p_kind,p_month,v_version);

  return jsonb_build_object(
    'success',true,'studentId',p_student_id,'kind',p_kind,
    'month',p_month,'version',v_version,'gateRevision',v_gate,
    'masterEpoch',v_epoch,'actorId',v_actor);
end;
$m101$;

revoke all on function public.m101_guarded_academic_write(
  text,uuid,text,date,integer,jsonb,text
) from public,anon,authenticated;
grant execute on function public.m101_guarded_academic_write(
  text,uuid,text,date,integer,jsonb,text
) to service_role;

-- Verify effective privileges and preserve ability to read source rows.
do $check$
declare v_table text;
begin
  foreach v_table in array array[
    'public.student_academic_profiles',
    'public.student_monthly_attitudes'
  ] loop
    if has_table_privilege('service_role',v_table,'INSERT')
      or has_table_privilege('service_role',v_table,'UPDATE')
    then raise exception 'M101_DIRECT_ACADEMIC_DML_STILL_GRANTED'
      using errcode='23514';end if;
    if not has_table_privilege('service_role',v_table,'SELECT')
    then raise exception 'M101_ACADEMIC_SELECT_REMOVED'
      using errcode='23514';end if;
  end loop;
end;
$check$;
commit;
notify pgrst,'reload schema';
