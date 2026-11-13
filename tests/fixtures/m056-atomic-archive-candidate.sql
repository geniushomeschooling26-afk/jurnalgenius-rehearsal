-- M-056 CI-ONLY transactional candidate: lock existing counselor source
-- through immutable archive INSERT. DO NOT MIGRATE TO STAGING/PRODUCTION.
-- This is not connected to the live report creation HTTP route.
begin;
create function public.m056_archive_consistent_candidate(
  p_student_id uuid,p_month date,p_hash text,p_snapshot jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_report public.counselor_reports%rowtype;
  v_saved public.student_report_draft_archives%rowtype;
  v_new uuid;
  v_note jsonb;
  v_valid boolean;
begin
  if p_student_id is null or p_month is null
    or p_month<>date_trunc('month',p_month)::date
    or p_hash is null or p_hash !~ '^[a-f0-9]{64}$'
    or p_snapshot is null or jsonb_typeof(p_snapshot)<>'object'
    or octet_length(p_snapshot::text)>900000
    or p_snapshot->>'reportType'<>'internal_preview'
    or p_snapshot->>'finalized'<>'false'
    or p_snapshot->>'issuable'<>'false'
    or p_snapshot->>'activityTruncated'<>'false'
    or p_snapshot->'student'->>'id'<>p_student_id::text
    or p_snapshot->>'month'<>to_char(p_month,'YYYY-MM')
    or jsonb_typeof(p_snapshot->'activities')<>'array'
    or jsonb_typeof(p_snapshot->'journalEntryCounts')<>'object'
  then return jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');end if;

  -- One existing source row is REQUIRED. Absent sources need a separate,
  -- coordinated lock on counselor creation too, so refuse rather than
  -- claiming an absence-check is transactionally safe.
  select * into v_report from public.counselor_reports
  where student_id=p_student_id and report_month=p_month for share;
  if not found then
    return jsonb_build_object('success',false,'code','NO_LOCKABLE_COUNSELOR_SOURCE');
  end if;

  v_note=p_snapshot->'counselor';
  if v_report.status in ('submitted','verified') then
    v_valid= v_note is not null
      and jsonb_typeof(v_note)='object'
      and v_note->>'status'=v_report.status
      and v_note->>'id'=v_report.id::text
      and v_note->>'version'=v_report.version::text
      and v_note->>'behaviorDescription'=v_report.behavior_description
      and v_note->>'followUpPlan'=v_report.follow_up_plan;
  else
    v_valid=(v_note is null or v_note='null'::jsonb);
  end if;
  if not coalesce(v_valid,false) then
    return jsonb_build_object('success',false,'code','COUNSELOR_SOURCE_CHANGED');
  end if;

  -- The same transaction retains the FOR SHARE lock while inserting a
  -- real immutable archive. A concurrent withdraw/resubmit must wait.
  insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data,status)
  values(p_student_id,p_month,p_hash,p_snapshot,'draft')
  on conflict(student_id,report_month,snapshot_hash) do nothing
  returning id into v_new;

  if v_new is null then
    select * into v_saved from public.student_report_draft_archives
      where student_id=p_student_id and report_month=p_month
        and snapshot_hash=p_hash;
    if not found or v_saved.snapshot_data<>p_snapshot
      or v_saved.status<>'draft' then
      raise exception 'M056_HASH_COLLISION_OR_TAMPERED_ARCHIVE' using errcode='23505';
    end if;
    return jsonb_build_object('success',true,'status','reused',
      'id',v_saved.id,'snapshotHash',p_hash);
  end if;
  return jsonb_build_object('success',true,'status','created',
    'id',v_new,'snapshotHash',p_hash);
end;
$fn$;
revoke all on function public.m056_archive_consistent_candidate(
  uuid,date,text,jsonb) from public,anon,authenticated;
grant execute on function public.m056_archive_consistent_candidate(
  uuid,date,text,jsonb) to service_role;
commit;
