-- M-104 CI-ONLY journal source cutover, AFTER M-103 baseline HTTP suite.
-- Disposable internal Docker PostgreSQL only. NEVER RUN ON SCHOOL SUPABASE.
-- This privileged postgres SECURITY DEFINER is TEST-ONLY, NOT production least privilege.
-- Do not change active journal routes or production release flags.
begin;

-- Add isolated pupils C (authorized independent) and D (unauthorized control).
insert into public.students(id,code,name,level,category) values
 ('20000000-0000-4000-8000-000000000073','M104-S3','M104 Synthetic C','SD','SD'),
 ('20000000-0000-4000-8000-000000000074','M104-S4','M104 Synthetic D','SD','SD');
-- M-049 originally grants admin A only. Add B and C for journal union tests;
-- leave D ungranted for a precise out-of-scope negative control.
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values
 ('47000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000072','manage'),
 ('47000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000073','manage');

-- Close BOTH DML and definer-RPC bypasses. Keep SELECT for readbacks.
revoke insert,update,delete on table public.journals,public.journal_students
  from service_role;
revoke execute on function public.create_journal_from_payload(jsonb)
  from service_role;
revoke execute on function public.update_journal_from_payload(jsonb)
  from service_role;

create table public.m104_journal_write_audits(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  journal_id uuid not null references public.journals(id),
  operation text not null check(operation in ('create','replace')),
  old_month date,
  new_month date not null,
  affected_students uuid[] not null check(cardinality(affected_students)>0),
  revision_after integer not null check(revision_after>=0),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m104_journal_write_audits enable row level security;
revoke all on public.m104_journal_write_audits from
  public,anon,authenticated,service_role;
grant select on public.m104_journal_write_audits to service_role;

create function public.m104_guarded_journal_write(
  p_session_digest text,p_operation text,p_payload jsonb,
  p_expected_revision integer,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m104$
declare
  v_actor uuid;
  v_epoch bigint;
  v_key text;
  v_original_key text;
  v_new_key text;
  v_keys text[];
  v_journal_id uuid;
  v_current_revision integer;
  v_old_date date;
  v_new_date date;
  v_old_month date;
  v_new_month date;
  v_old_ids uuid[] := array[]::uuid[];
  v_new_ids uuid[] := array[]::uuid[];
  v_all_ids uuid[];
  v_s jsonb;
  v_student_id uuid;
  v_grant boolean;
  v_result jsonb;
  v_final_revision integer;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
     or p_operation is null or p_operation not in ('create','replace')
     or p_payload is null or jsonb_typeof(p_payload)<>'object'
     or length(p_payload::text)>32000
     or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
     or p_expected_revision is null or p_expected_revision<0
     or (p_operation='create' and p_expected_revision<>0)
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  v_new_key:=nullif(btrim(p_payload->>'sessionKey'),'');
  v_original_key:=nullif(btrim(p_payload->>'originalSessionKey'),'');
  if v_new_key is null or length(v_new_key)>140
     or (p_operation='replace' and (v_original_key is null
       or length(v_original_key)>140))
     or (p_operation='create' and v_original_key is not null)
     or coalesce(jsonb_typeof(p_payload->'siswa'),'')<>'array'
     or jsonb_array_length(p_payload->'siswa') not between 1 and 100
     or coalesce(p_payload->>'tanggal','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  -- Date validation precedes any mutation; malformed dates raise and roll back.
  v_new_date:=(p_payload->>'tanggal')::date;
  v_new_month:=date_trunc('month',v_new_date)::date;

  -- Lock revocable staff identity/session before the transaction's journal locks.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
  for share of t,s;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;

  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;

  -- Journal/session identity locks BEFORE any old membership enumeration.
  -- Including the absent create key prevents two cooperative phantom creates.
  select array_agg(k order by k) into v_keys
  from (select distinct unnest(array[v_original_key,v_new_key]) as k) q
  where k is not null;
  foreach v_key in array v_keys loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('m104:session:'||v_key,0));
  end loop;

  if p_operation='replace' then
    select j.id,j.journal_date,j.sheet_sync_revision
      into v_journal_id,v_old_date,v_current_revision
    from public.journals j where j.session_key=v_original_key for update;
    if v_journal_id is null then
      return jsonb_build_object('success',false,'code','JOURNAL_NOT_FOUND');end if;
    -- The row lock fixes the old membership set against cooperating writers.
    select coalesce(array_agg(js.student_id order by js.student_id),
      array[]::uuid[]) into v_old_ids
    from public.journal_students js where js.journal_id=v_journal_id;
    v_old_month:=date_trunc('month',v_old_date)::date;
  end if;

  -- Resolve new members against authoritative student ID + category, not
  -- client-supplied UUIDs, and reject duplicate/unknown participants.
  for v_s in select value from jsonb_array_elements(p_payload->'siswa') loop
    if jsonb_typeof(v_s)<>'object' then
      return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
    select st.id into v_student_id
    from public.students st
    where st.code=btrim(v_s->>'id') and st.category=btrim(v_s->>'kategori')
      and st.is_active=true;
    if v_student_id is null then
      return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');end if;
    if v_student_id=any(v_new_ids) then
      return jsonb_build_object('success',false,'code','DUPLICATE_STUDENT');end if;
    v_new_ids:=array_append(v_new_ids,v_student_id);
  end loop;

  select array_agg(distinct x.id order by x.id) into v_all_ids
  from unnest(v_old_ids||v_new_ids) x(id);

  -- Authorize EVERY affected student, including students removed on replace.
  -- Ordered scope locks and student gates are held through audit commit/rollback.
  foreach v_student_id in array v_all_ids loop
    select true into v_grant from public.m049_staff_student_scopes g
      where g.staff_id=v_actor and g.student_id=v_student_id
        and g.grant_kind='manage' for share;
    if not found then
      return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
  end loop;
  foreach v_student_id in array v_all_ids loop
    perform public.m059_take_student_gate(v_student_id);
  end loop;

  if p_operation='replace' then
    -- CAS is checked under the journal identity lock and all member gates.
    if v_current_revision<>p_expected_revision then
      return jsonb_build_object('success',false,'code','VERSION_CONFLICT');end if;
    if v_old_ids is distinct from (
      select coalesce(array_agg(js.student_id order by js.student_id),
        array[]::uuid[]) from public.journal_students js
      where js.journal_id=v_journal_id
    ) then
      raise exception 'M104_MEMBERSHIP_DRIFT' using errcode='40001';end if;
    v_result:=public.update_journal_from_payload(p_payload);
  else
    v_result:=public.create_journal_from_payload(p_payload);
  end if;

  if v_result->'success' is distinct from 'true'::jsonb then
    return v_result; -- No audit/revision for invalid or conflicted writes.
  end if;
  v_journal_id:=(v_result->'data'->>'journalId')::uuid;
  select sheet_sync_revision into strict v_final_revision
    from public.journals where id=v_journal_id;

  foreach v_student_id in array v_all_ids loop
    update public.m059_student_write_gates
      set revision=revision+1,updated_at=clock_timestamp()
      where student_id=v_student_id;
  end loop;

  -- Audit uniqueness failure raises 23505: entire journal + membership +
  -- every student gate revision and the original journal trigger roll back.
  insert into public.m104_journal_write_audits(
    request_id,actor_id,journal_id,operation,old_month,new_month,
    affected_students,revision_after
  ) values(
    p_request_id,v_actor,v_journal_id,p_operation,v_old_month,v_new_month,
    v_all_ids,v_final_revision
  );
  return jsonb_build_object('success',true,'journalId',v_journal_id,
    'operation',p_operation,'revision',v_final_revision,
    'actorId',v_actor,'affectedStudents',v_all_ids,
    'oldMonth',v_old_month,'newMonth',v_new_month,'masterEpoch',v_epoch);
end;
$m104$;

revoke all on function public.m104_guarded_journal_write(
  text,text,jsonb,integer,text) from public,anon,authenticated;
grant execute on function public.m104_guarded_journal_write(
  text,text,jsonb,integer,text) to service_role;

-- Fail fixture installation if service_role can still reach source DML
-- or the original exposed SECURITY DEFINER functions.
do $m104_check$
declare v_table text;
begin
  foreach v_table in array array['public.journals','public.journal_students'] loop
    if has_table_privilege('service_role',v_table,'INSERT')
      or has_table_privilege('service_role',v_table,'UPDATE')
      or has_table_privilege('service_role',v_table,'DELETE')
    then raise exception 'M104_DIRECT_JOURNAL_DML_STILL_GRANTED'
      using errcode='23514';end if;
    if not has_table_privilege('service_role',v_table,'SELECT')
    then raise exception 'M104_JOURNAL_SELECT_REVOKED' using errcode='23514';end if;
  end loop;
  if has_function_privilege('service_role',
     'public.create_journal_from_payload(jsonb)','EXECUTE')
     or has_function_privilege('service_role',
     'public.update_journal_from_payload(jsonb)','EXECUTE')
  then raise exception 'M104_LEGACY_JOURNAL_RPC_STILL_EXECUTABLE'
    using errcode='23514';end if;
end;
$m104_check$;
commit;
notify pgrst,'reload schema';
