-- M-111 DOCKER-ONLY canonical teacher/subject contract after M-109.
-- NEVER DEPLOY to school Supabase, staging or production.
begin;
do $pre$
declare v_table text;v_field text;v_conflict boolean;
begin
  if (select pg_get_userbyid(proowner) from pg_proc
      where oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure)
      is distinct from 'm108_master_owner'
  then raise exception 'M111_PRIVATE_OWNER_REQUIRED' using errcode='23514';end if;
  if not exists (
    select 1 from public.m047_staff_sessions t
    join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    where t.session_digest=repeat('5',64) and t.revoked_at is null
      and t.expires_at>clock_timestamp()
      and s.role='academic_admin' and s.active
      and s.m047_auth_epoch=t.auth_epoch
  ) then raise exception 'M111_REQUIRES_M109_FINAL_SESSION'
    using errcode='23514';end if;
  foreach v_table in array array['public.teachers','public.subjects'] loop
    foreach v_field in array array['code','name'] loop
      execute format('select exists(select 1 from %s group by lower(%I) having count(*)>1)',
        v_table,v_field) into v_conflict;
      if v_conflict then
        raise exception 'M111_EXISTING_CASEFOLD_COLLISION: % %',
          v_table,v_field using errcode='23514';end if;
    end loop;
  end loop;
end;
$pre$;
-- Synthetic legacy uppercase rows prove lower(code) is DB-enforced.
insert into public.teachers(code,name,is_active)
values('M111-LEGACY-TEACH','M111 Legacy Guru',true);
insert into public.subjects(code,name,is_active)
values('M111-LEGACY-SUBJECT','M111 Legacy Mapel',true);
create unique index m111_teacher_code_ci_uq on public.teachers(lower(code));
create unique index m111_teacher_name_ci_uq on public.teachers(lower(name));
create unique index m111_subject_code_ci_uq on public.subjects(lower(code));
create unique index m111_subject_name_ci_uq on public.subjects(lower(name));
-- Keep the M-108 private non-superuser owner and all existing privileges,
-- session+grant FOR SHARE, global epoch CAS, fanout and actor audit intact.
create or replace function m108_master_private.m107_guarded_master_write(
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
       or (p_resource='teacher' and p_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$')
       or (p_resource='subject' and p_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$')
       or p_name is null
       or (p_resource='teacher' and length(btrim(p_name)) not between 3 and 80)
       or (p_resource='subject' and length(btrim(p_name)) not between 2 and 100)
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
-- M-108 deliberately removed subject grant; restore ONLY fixed synthetic
-- admin for this later test after M-109 revocation proof has completed.
insert into public.m107_master_global_grants(staff_id,resource,grant_kind)
values('47000000-0000-4000-8000-000000000001','subject','manage');
create function public.m111_master_contract_proof()
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select jsonb_build_object(
    'owner',pg_get_userbyid(p.proowner),
    'isDefiner',p.prosecdef,
    'teacherLowercase',position(
      'p_resource=''teacher'' and p_code !~ ''^[a-z0-9]+(-[a-z0-9]+)*$'''
      in p.prosrc)>0,
    'teacherName3to80',position(
      'p_resource=''teacher'' and length(btrim(p_name)) not between 3 and 80'
      in p.prosrc)>0,
    'subjectName2to100',position(
      'p_resource=''subject'' and length(btrim(p_name)) not between 2 and 100'
      in p.prosrc)>0,
    'uniqueIndexes',(select count(*) from pg_index i
      join pg_class c on c.oid=i.indexrelid
      where c.relname in ('m111_teacher_code_ci_uq','m111_teacher_name_ci_uq',
        'm111_subject_code_ci_uq','m111_subject_name_ci_uq')
        and i.indisunique and i.indisvalid),
    'directTeacherUpdate',has_any_column_privilege(
      'service_role','public.teachers','UPDATE'),
    'directSubjectUpdate',has_any_column_privilege(
      'service_role','public.subjects','UPDATE'),
    'directEpochUpdate',has_any_column_privilege(
      'service_role','public.m082_master_epoch','UPDATE'),
    'ownerBypassRls',(select rolbypassrls from pg_roles
      where rolname='m108_master_owner')
  ) from pg_proc p
  where p.oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure;
$fn$;
revoke all on function public.m111_master_contract_proof()
  from public,anon,authenticated;
grant execute on function public.m111_master_contract_proof()
  to service_role;
do $check$
begin
  if exists (select 1 from pg_roles where rolname='m108_master_owner'
      and (rolsuper or rolbypassrls or rolcanlogin))
  then raise exception 'M111_OWNER_OVERPRIVILEGED' using errcode='23514';end if;
  if has_any_column_privilege('service_role','public.teachers','UPDATE')
    or has_any_column_privilege('service_role','public.subjects','UPDATE')
    or has_any_column_privilege('service_role','public.m082_master_epoch','UPDATE')
  then raise exception 'M111_DIRECT_DML_REOPENED' using errcode='23514';end if;
  if to_regprocedure('public.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)') is not null
  then raise exception 'M111_OLD_PUBLIC_DEFINER_RESTORED' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
