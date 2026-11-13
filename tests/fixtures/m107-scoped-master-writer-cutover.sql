-- M-107 DOCKER-ONLY shared teacher/subject master writer proof AFTER M-105.
-- NEVER RUN ON SCHOOL SUPABASE OR ANY DEPLOYED ENVIRONMENT.
-- This postgres-owned SECURITY DEFINER is TEST-ONLY, NOT production least privilege.
-- No application endpoint, permission, schema migration or login is activated.
begin;

-- Close the legacy direct master DML and uncoordinated teacher RPC.
-- Existing SELECT stays available for report and UI readbacks.
revoke insert,update,delete on table public.teachers,public.subjects
  from service_role;
revoke update on table public.m082_master_epoch from service_role;
revoke execute on function public.m082_rename_teacher(uuid,text)
  from service_role;

-- Explicit GLOBAL master authority. A per-student grant alone would be
-- insufficient for a shared label used in another student's report.
-- This grant is written only by privileged disposable SQL, never service JWT.
create table public.m107_master_global_grants (
  staff_id uuid not null references m042_audit_prototype.staff_identities(id),
  resource text not null check(resource in ('teacher','subject')),
  grant_kind text not null check(grant_kind='manage'),
  primary key(staff_id,resource)
);
alter table public.m107_master_global_grants enable row level security;
revoke all on public.m107_master_global_grants
  from public,anon,authenticated,service_role;
insert into public.m107_master_global_grants(staff_id,resource,grant_kind)
values
 ('47000000-0000-4000-8000-000000000001','teacher','manage'),
 ('47000000-0000-4000-8000-000000000001','subject','manage');

create table public.m107_master_write_audits (
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  resource text not null check(resource in ('teacher','subject')),
  operation text not null check(operation in ('create','update','status')),
  master_id uuid not null,
  affected_students uuid[] not null,
  affected_months date[] not null,
  epoch_after bigint not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m107_master_write_audits enable row level security;
revoke all on public.m107_master_write_audits
  from public,anon,authenticated,service_role;
grant select on public.m107_master_write_audits to service_role;

create function public.m107_guarded_master_write(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text,p_hold_ms integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m107$
declare
  v_actor uuid;
  v_epoch bigint;
  v_id uuid;
  v_students uuid[]:=array[]::uuid[];
  v_months date[]:=array[]::date[];
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_resource is null or p_resource not in ('teacher','subject')
    or p_operation is null or p_operation not in ('create','update','status')
    or p_expected_epoch is null or p_expected_epoch<0
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_hold_ms is null or p_hold_ms not between 0 and 1200
    or (p_operation='create' and (p_master_id is not null or p_active is not null))
    or (p_operation in ('update','status') and p_master_id is null)
    or (p_operation='update' and p_active is not null)
    or (p_operation='status' and
      (p_code is not null or p_name is not null or p_active is null))
  then
    return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;
  if p_operation in ('create','update') then
    if p_code is null or length(p_code)>60
       or (p_resource='teacher' and p_code !~ '^[A-Z][A-Z0-9-]+$')
       or (p_resource='subject' and p_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$')
       or p_name is null or length(btrim(p_name)) not between 2 and 100
       or p_name<>btrim(p_name)
    then
      return jsonb_build_object('success',false,'code','INVALID_INPUT');
    end if;
  end if;

  -- Real synthetic staff session + role/epoch + explicit global authority
  -- are held through epoch update, source mutation and actor audit.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m107_master_global_grants g
    on g.staff_id=t.staff_id and g.resource=p_resource
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_MASTER_DENIED');
  end if;

  -- The epoch row serializes CREATE even before its master ID/code exists.
  -- M-082 readers and M-104 journal writers take FOR SHARE on this same
  -- row first, so they cannot read/write across a cooperating master edit.
  update public.m082_master_epoch set revision=revision+1
    where id=1 and revision=p_expected_epoch returning revision into v_epoch;
  if v_epoch is null then
    return jsonb_build_object('success',false,'code','VERSION_CONFLICT');
  end if;
  if p_hold_ms>0 then perform pg_catalog.pg_sleep(p_hold_ms/1000.0);end if;

  -- Capture all referencing students/months, not just the requested pupil.
  -- Teacher also appears in counselor_reports, not only journals.
  if p_operation<>'create' then
    if p_resource='teacher' then
      select
        coalesce(array_agg(distinct x.student_id order by x.student_id),
          array[]::uuid[]),
        coalesce(array_agg(distinct x.report_month order by x.report_month),
          array[]::date[])
      into v_students,v_months
      from (
        select js.student_id,date_trunc('month',j.journal_date)::date as report_month
        from public.journals j
        join public.journal_students js on js.journal_id=j.id
        where j.teacher_id=p_master_id
        union all
        select cr.student_id,cr.report_month
        from public.counselor_reports cr
        where cr.counselor_teacher_id=p_master_id
      ) x;
    else
      select
        coalesce(array_agg(distinct js.student_id order by js.student_id),
          array[]::uuid[]),
        coalesce(array_agg(distinct date_trunc('month',j.journal_date)::date
          order by date_trunc('month',j.journal_date)::date),array[]::date[])
      into v_students,v_months
      from public.journals j
      join public.journal_students js on js.journal_id=j.id
      where j.subject_id=p_master_id;
    end if;
  end if;

  if p_resource='teacher' then
    if p_operation='create' then
      insert into public.teachers(code,name,is_active)
      values(p_code,p_name,true) returning id into v_id;
    elsif p_operation='update' then
      update public.teachers set code=p_code,name=p_name,
        updated_at=clock_timestamp()
      where id=p_master_id returning id into v_id;
    else
      update public.teachers set is_active=p_active,
        updated_at=clock_timestamp()
      where id=p_master_id returning id into v_id;
    end if;
  else
    if p_operation='create' then
      insert into public.subjects(code,name,is_active)
      values(p_code,p_name,true) returning id into v_id;
    elsif p_operation='update' then
      update public.subjects set code=p_code,name=p_name,
        updated_at=clock_timestamp()
      where id=p_master_id returning id into v_id;
    else
      update public.subjects set is_active=p_active,
        updated_at=clock_timestamp()
      where id=p_master_id returning id into v_id;
    end if;
  end if;
  if v_id is null then
    -- Exception rolls back even the already-incremented global epoch.
    raise exception 'M107_MASTER_NOT_FOUND' using errcode='23514';
  end if;

  -- Duplicate request ID raises 23505 and rolls back master, epoch and audit.
  insert into public.m107_master_write_audits(
    request_id,actor_id,resource,operation,master_id,
    affected_students,affected_months,epoch_after
  ) values(
    p_request_id,v_actor,p_resource,p_operation,v_id,
    v_students,v_months,v_epoch
  );
  return jsonb_build_object('success',true,'resource',p_resource,
    'operation',p_operation,'masterId',v_id,'actorId',v_actor,
    'masterEpoch',v_epoch,'affectedStudents',v_students,
    'affectedMonths',v_months);
end;
$m107$;

revoke all on function public.m107_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  from public,anon,authenticated;
grant execute on function public.m107_guarded_master_write(
  text,text,text,uuid,text,text,boolean,bigint,text,integer)
  to service_role;

do $m107_check$
declare v_table text;v_verb text;
begin
  foreach v_table in array array['public.teachers','public.subjects'] loop
    foreach v_verb in array array['INSERT','UPDATE','DELETE'] loop
      if has_table_privilege('service_role',v_table,v_verb) then
        raise exception 'M107_MASTER_DIRECT_DML_REMAINS: % %',v_table,v_verb
          using errcode='23514';
      end if;
    end loop;
    if has_any_column_privilege('service_role',v_table,'UPDATE') then
      raise exception 'M107_MASTER_COLUMN_UPDATE_REMAINS: %',v_table
        using errcode='23514';
    end if;
    if not has_table_privilege('service_role',v_table,'SELECT') then
      raise exception 'M107_MASTER_SELECT_REVOKED: %',v_table
        using errcode='23514';
    end if;
  end loop;
  if has_table_privilege('service_role','public.m082_master_epoch','UPDATE')
    or has_any_column_privilege('service_role',
      'public.m082_master_epoch','UPDATE') then
    raise exception 'M107_UNGUARDED_EPOCH_UPDATE_REMAINS'
      using errcode='23514';
  end if;
  if has_function_privilege('service_role',
    'public.m082_rename_teacher(uuid,text)','EXECUTE') then
    raise exception 'M107_LEGACY_MASTER_RPC_EXECUTABLE'
      using errcode='23514';
  end if;
  if has_table_privilege('service_role',
    'public.m107_master_global_grants','SELECT')
    or has_table_privilege('service_role',
      'public.m107_master_global_grants','UPDATE') then
    raise exception 'M107_GLOBAL_GRANT_PUBLICLY_EXPOSED'
      using errcode='23514';
  end if;
end;
$m107_check$;
commit;
notify pgrst,'reload schema';
