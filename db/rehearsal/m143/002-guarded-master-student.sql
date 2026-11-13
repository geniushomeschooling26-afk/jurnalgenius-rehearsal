-- M-143B REVIEW CANDIDATE ONLY. No hosted deployment.
-- Apply atomically after 001-auth-counselor.sql. No synthetic enrollment or hold parameters.
-- Abort on legacy identity collisions or noncanonical values. No silent rewrite.
do $pre$
begin
 if exists(select 1 from public.students group by category,lower(code) having count(*)>1)
 or exists(select 1 from public.teachers group by lower(code) having count(*)>1)
 or exists(select 1 from public.teachers group by lower(name) having count(*)>1)
 or exists(select 1 from public.subjects group by lower(code) having count(*)>1)
 or exists(select 1 from public.subjects group by lower(name) having count(*)>1)
 then raise exception 'M143B_EXISTING_IDENTITY_COLLISION';end if;
 if exists(select 1 from public.teachers where code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60 or name<>btrim(name) or length(name) not between 3 and 80)
 or exists(select 1 from public.subjects where code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60 or name<>btrim(name) or length(name) not between 2 and 100)
 or exists(select 1 from public.students where code !~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' or length(code)>40 or name<>btrim(name) or name<>regexp_replace(name,'[[:space:]]+',' ','g') or name ~ '[[:cntrl:]]' or length(name) not between 2 and 100 or category not in ('SD','SMP','SMA','Independent') or (category<>'Independent' and level<>category))
 then raise exception 'M143B_NONCANONICAL_BASELINE_REQUIRES_REVIEW';end if;
end;$pre$;
create unique index m111_teacher_code_ci_uq on public.teachers(lower(code));
create unique index m111_teacher_name_ci_uq on public.teachers(lower(name));
create unique index m111_subject_code_ci_uq on public.subjects(lower(code));
create unique index m111_subject_name_ci_uq on public.subjects(lower(name));


create table public.m107_master_global_grants (
  staff_id uuid not null references m042_audit_prototype.staff_identities(id),
  resource text not null check(resource in ('teacher','subject')),
  grant_kind text not null check(grant_kind='manage'),
  primary key(staff_id,resource)
);
alter table public.m107_master_global_grants enable row level security;
revoke all on public.m107_master_global_grants
  from public,anon,authenticated,service_role;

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

create role m108_master_owner
  nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m108_master_private;
grant usage,create on schema m108_master_private to m108_master_owner;
revoke all on schema m108_master_private from public,anon,authenticated;
grant usage on schema m108_master_private to service_role;
grant usage on schema m042_audit_prototype to m108_master_owner;
grant usage on schema public to m108_master_owner;
grant select on public.teachers,public.subjects,public.m082_master_epoch,
  public.m047_staff_sessions,public.m107_master_global_grants,
  public.journals,public.journal_students,public.counselor_reports
  to m108_master_owner;
grant select on m042_audit_prototype.staff_identities to m108_master_owner;
grant insert(code,name,is_active) on public.teachers to m108_master_owner;
grant insert(code,name,is_active) on public.subjects to m108_master_owner;
grant update(code,name,is_active,updated_at) on public.teachers
  to m108_master_owner;
grant update(code,name,is_active,updated_at) on public.subjects
  to m108_master_owner;
grant update(revision) on public.m082_master_epoch to m108_master_owner;
grant insert(request_id,actor_id,resource,operation,master_id,
  affected_students,affected_months,epoch_after)
  on public.m107_master_write_audits to m108_master_owner;
grant update(revoked_at) on public.m047_staff_sessions to m108_master_owner;
grant update(active) on m042_audit_prototype.staff_identities
  to m108_master_owner;
grant update(grant_kind) on public.m107_master_global_grants
  to m108_master_owner;
create policy m108_teacher_select on public.teachers
  for select to m108_master_owner using(true);
create policy m108_teacher_insert on public.teachers
  for insert to m108_master_owner with check(true);
create policy m108_teacher_update on public.teachers
  for update to m108_master_owner using(true) with check(true);
create policy m108_subject_select on public.subjects
  for select to m108_master_owner using(true);
create policy m108_subject_insert on public.subjects
  for insert to m108_master_owner with check(true);
create policy m108_subject_update on public.subjects
  for update to m108_master_owner using(true) with check(true);
create policy m108_epoch_select on public.m082_master_epoch
  for select to m108_master_owner using(true);
create policy m108_epoch_update on public.m082_master_epoch
  for update to m108_master_owner using(true) with check(true);
create policy m108_session_select on public.m047_staff_sessions
  for select to m108_master_owner using(true);
create policy m108_session_lock_only on public.m047_staff_sessions
  for update to m108_master_owner using(true) with check(false);
create policy m108_staff_select on m042_audit_prototype.staff_identities
  for select to m108_master_owner using(true);
create policy m108_staff_lock_only on m042_audit_prototype.staff_identities
  for update to m108_master_owner using(true) with check(false);
create policy m108_grant_select on public.m107_master_global_grants
  for select to m108_master_owner using(true);
create policy m108_grant_lock_only on public.m107_master_global_grants
  for update to m108_master_owner using(true) with check(false);
create policy m108_journals_select on public.journals
  for select to m108_master_owner using(true);
create policy m108_members_select on public.journal_students
  for select to m108_master_owner using(true);
create policy m108_counselor_select on public.counselor_reports
  for select to m108_master_owner using(true);
create policy m108_audit_insert on public.m107_master_write_audits
  for insert to m108_master_owner with check(true);

set local role m108_master_owner;

create function m108_master_private.m107_guarded_master_write(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text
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
  update public.m082_master_epoch set revision=revision+1
    where id=1 and revision=p_expected_epoch returning revision into v_epoch;
  if v_epoch is null then
    return jsonb_build_object('success',false,'code','VERSION_CONFLICT');
  end if;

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
    raise exception 'M107_MASTER_NOT_FOUND' using errcode='23514';
  end if;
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

reset role;

create function public.m108_guarded_master_write(p_session_digest text,p_resource text,p_operation text,p_master_id uuid,p_code text,p_name text,p_active boolean,p_expected_epoch bigint,p_request_id text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m108_master_private.m107_guarded_master_write(p_session_digest,p_resource,p_operation,p_master_id,p_code,p_name,p_active,p_expected_epoch,p_request_id);
$fn$;
revoke all on function public.m108_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text),m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.m108_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text),m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text) to service_role;


create function public.m113_master_write_with_row(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m113$
declare
  v_result jsonb;
  v_row jsonb;
  v_id uuid;
begin
  v_result:=public.m108_guarded_master_write(
    p_session_digest,p_resource,p_operation,p_master_id,p_code,p_name,
    p_active,p_expected_epoch,p_request_id);
  if coalesce(v_result->>'success','false')<>'true'
  then return v_result;end if;
  v_id:=(v_result->>'masterId')::uuid;
  if v_result->>'resource'='teacher' then
    select jsonb_build_object(
      'id',t.id,'code',t.code,'name',t.name,'isActive',t.is_active,
      'createdAt',t.created_at,'updatedAt',t.updated_at)
    into v_row from public.teachers t where t.id=v_id;
  elsif v_result->>'resource'='subject' then
    select jsonb_build_object(
      'id',s.id,'code',s.code,'name',s.name,'isActive',s.is_active,
      'createdAt',s.created_at,'updatedAt',s.updated_at)
    into v_row from public.subjects s where s.id=v_id;
  else
    raise exception 'M113_UNEXPECTED_RESOURCE'
      using errcode='23514';
  end if;
  if v_row is null then
    raise exception 'M113_SOURCE_ROW_MISSING'
      using errcode='23514';
  end if;
  return v_result || jsonb_build_object('masterRecord',v_row);
end;
$m113$;
revoke all on function public.m113_master_write_with_row(
  text,text,text,uuid,text,text,boolean,bigint,text)
  from public,anon,authenticated;
grant execute on function public.m113_master_write_with_row(
  text,text,text,uuid,text,text,boolean,bigint,text)
  to service_role;

set local role m108_master_owner;
create function m108_master_private.m121_master_bootstrap_for_staff(
  p_session_digest text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m121$
declare
  v_actor uuid;
  v_epoch bigint;
begin
  if p_session_digest is null
    or p_session_digest !~ '^[a-f0-9]{64}$' then return null;end if;
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m107_master_global_grants g_teacher
    on g_teacher.staff_id=s.id and g_teacher.resource='teacher'
  join public.m107_master_global_grants g_subject
    on g_subject.staff_id=s.id and g_subject.resource='subject'
  where t.session_digest=p_session_digest
    and t.revoked_at is null
    and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g_teacher.grant_kind='manage'
    and g_subject.grant_kind='manage'
  for share of t,s,g_teacher,g_subject;
  if v_actor is null then return null;end if;
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M121_MASTER_EPOCH_MISSING' using errcode='23514';
  end if;
  return jsonb_build_object(
    'actorId',v_actor,'role','academic_admin','masterEpoch',v_epoch
  );
end;
$m121$;
reset role;
create function public.m121_master_bootstrap_for_staff(p_session_digest text)
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m121$
  select m108_master_private.m121_master_bootstrap_for_staff(p_session_digest);
$m121$;
revoke all on function public.m121_master_bootstrap_for_staff(text)
  from public,anon,authenticated;
revoke all on function m108_master_private.m121_master_bootstrap_for_staff(text)
  from public,anon,authenticated;
grant execute on function m108_master_private.m121_master_bootstrap_for_staff(text)
  to service_role;
grant execute on function public.m121_master_bootstrap_for_staff(text)
  to service_role;

set local role m108_master_owner;
create function m108_master_private.m116_master_list_for_staff(
  p_session_digest text,p_resource text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m123_read$
declare
  v_auth jsonb;
  v_records jsonb;
  v_count bigint;
begin
  if p_session_digest is null
    or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_resource is null
    or p_resource not in ('teacher','subject') then return null;end if;
  v_auth:=m108_master_private.m121_master_bootstrap_for_staff(p_session_digest);
  if v_auth is null then return null;end if;
  if p_resource='teacher' then
    if exists(select 1 from public.teachers where
      code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60
      or name<>btrim(name) or length(name) not between 3 and 80)
    then raise exception 'M123_NONCANONICAL_TEACHER'
      using errcode='23514';end if;
    select count(*),coalesce(
      jsonb_agg(jsonb_build_object(
        'id',r.id,'code',r.code,'name',r.name,'isActive',r.is_active,
        'createdAt',r.created_at,'updatedAt',r.updated_at
      ) order by r.name,r.id),'[]'::jsonb)
    into v_count,v_records from (
      select id,code,name,is_active,created_at,updated_at
      from public.teachers order by name,id limit 5001
    ) r;
  else
    if exists(select 1 from public.subjects where
      code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(code)>60
      or name<>btrim(name) or length(name) not between 2 and 100)
    then raise exception 'M123_NONCANONICAL_SUBJECT'
      using errcode='23514';end if;
    select count(*),coalesce(
      jsonb_agg(jsonb_build_object(
        'id',r.id,'code',r.code,'name',r.name,'isActive',r.is_active,
        'createdAt',r.created_at,'updatedAt',r.updated_at
      ) order by r.name,r.id),'[]'::jsonb)
    into v_count,v_records from (
      select id,code,name,is_active,created_at,updated_at
      from public.subjects order by name,id limit 5001
    ) r;
  end if;
  if v_count>5000 then raise exception 'M123_MASTER_LIST_TOO_LARGE'
    using errcode='23514';end if;

  return jsonb_build_object('success',true,'resource',p_resource,
    'staffRole','academic_admin','actorId',v_auth->'actorId',
    'masterEpoch',v_auth->'masterEpoch','records',v_records);
end;
$m123_read$;
reset role;
create function public.m116_master_list_for_staff(
  p_session_digest text,p_resource text
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m123_wrapper$
  select m108_master_private.m116_master_list_for_staff(
    p_session_digest,p_resource);
$m123_wrapper$;
revoke all on function public.m116_master_list_for_staff(text,text)
  from public,anon,authenticated;
revoke all on function m108_master_private.m116_master_list_for_staff(text,text)
  from public,anon,authenticated;
grant execute on function m108_master_private.m116_master_list_for_staff(text,text)
  to service_role;
grant execute on function public.m116_master_list_for_staff(text,text)
  to service_role;

create unique index m124_students_category_code_ci_uq
  on public.students(category,lower(code));

create role m124_student_owner
  nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m124_student_private;
grant usage,create on schema m124_student_private to m124_student_owner;
revoke all on schema m124_student_private from public,anon,authenticated;
grant usage on schema m124_student_private to service_role;
grant usage on schema m042_audit_prototype,public to m124_student_owner;
create table public.m124_student_create_grants(
  staff_id uuid not null references m042_audit_prototype.staff_identities(id),
  category text not null check(category in ('SD','SMP','SMA','Independent')),
  grant_kind text not null check(grant_kind='manage'),
  primary key(staff_id,category)
);
alter table public.m124_student_create_grants enable row level security;
revoke all on public.m124_student_create_grants
  from public,anon,authenticated,service_role;

create table public.m124_student_create_audits(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null unique references public.students(id),
  code text not null,
  category text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m124_student_create_audits enable row level security;
revoke all on public.m124_student_create_audits
  from public,anon,authenticated,service_role;
grant select on public.m124_student_create_audits to service_role;
grant select on public.m047_staff_sessions,
  m042_audit_prototype.staff_identities,public.m124_student_create_grants,
  public.m082_master_epoch,public.students,
  public.m059_student_write_gates to m124_student_owner;
grant update(revoked_at) on public.m047_staff_sessions to m124_student_owner;
grant update(active) on m042_audit_prototype.staff_identities to m124_student_owner;
grant update(grant_kind) on public.m124_student_create_grants to m124_student_owner;
grant update(revision) on public.m082_master_epoch to m124_student_owner;
grant insert(code,name,level,category,display_all,is_active)
  on public.students to m124_student_owner;
grant insert(student_id) on public.m059_student_write_gates to m124_student_owner;
grant insert(request_id,actor_id,student_id,code,category)
  on public.m124_student_create_audits to m124_student_owner;

create policy m124_session_read on public.m047_staff_sessions
  for select to m124_student_owner using(true);
create policy m124_session_lock_only on public.m047_staff_sessions
  for update to m124_student_owner using(true) with check(false);
create policy m124_staff_read on m042_audit_prototype.staff_identities
  for select to m124_student_owner using(true);
create policy m124_staff_lock_only on m042_audit_prototype.staff_identities
  for update to m124_student_owner using(true) with check(false);
create policy m124_grant_read on public.m124_student_create_grants
  for select to m124_student_owner using(true);
create policy m124_grant_lock_only on public.m124_student_create_grants
  for update to m124_student_owner using(true) with check(false);
create policy m124_epoch_read on public.m082_master_epoch
  for select to m124_student_owner using(true);
create policy m124_epoch_lock_only on public.m082_master_epoch
  for update to m124_student_owner using(true) with check(false);
create policy m124_student_read on public.students
  for select to m124_student_owner using(true);
create policy m124_student_create on public.students
  for insert to m124_student_owner with check(true);
create policy m124_gate_read on public.m059_student_write_gates
  for select to m124_student_owner using(true);
create policy m124_gate_create on public.m059_student_write_gates
  for insert to m124_student_owner with check(true);
create policy m124_audit_append on public.m124_student_create_audits
  for insert to m124_student_owner with check(true);

set local role m124_student_owner;
create function m124_student_private.m124_guarded_student_create(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m124_create$
declare
  v_actor uuid;
  v_epoch bigint;
  v_student uuid;
  v_gate bigint;
  v_key bigint;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_code is null or char_length(p_code) not between 1 and 40
    or p_code !~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'
    or p_name is null or char_length(p_name) not between 2 and 100
    or p_name<>btrim(p_name) or p_name<>regexp_replace(p_name,'[[:space:]]+',' ','g') or p_name ~ '[[:cntrl:]]'
    or p_level is null or p_level not in ('SD','SMP','SMA')
    or p_category is null or p_category not in ('SD','SMP','SMA','Independent')
    or (p_category<>'Independent' and p_level<>p_category)
    or p_display_all is null
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'

  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m124_student_create_grants g
    on g.staff_id=t.staff_id and g.category=p_category
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_CREATE_DENIED');
  end if;
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M124_MASTER_EPOCH_MISSING' using errcode='23514';
  end if;
  v_key:=pg_catalog.hashtextextended(p_category||chr(31)||p_code,0);
  perform pg_catalog.pg_advisory_xact_lock(v_key);

  if exists(select 1 from public.students
     where category=p_category and lower(code)=lower(p_code)) then
    return jsonb_build_object('success',false,'code','STUDENT_DUPLICATE');
  end if;

  insert into public.students(code,name,level,category,display_all,is_active)
    values(p_code,p_name,p_level,p_category,p_display_all,true)
    returning id into strict v_student;
  insert into public.m059_student_write_gates(student_id)
    values(v_student) returning revision into strict v_gate;
  insert into public.m124_student_create_audits(
    request_id,actor_id,student_id,code,category)
  values(p_request_id,v_actor,v_student,p_code,p_category);

  return jsonb_build_object('success',true,'studentId',v_student,
    'actorId',v_actor,'code',p_code,'category',p_category,
    'gateRevision',v_gate,'masterEpoch',v_epoch);
end;
$m124_create$;
reset role;

create function public.m124_guarded_student_create(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m124_wrapper$
  select m124_student_private.m124_guarded_student_create(
    p_session_digest,p_code,p_name,p_level,p_category,p_display_all,
    p_request_id);
$m124_wrapper$;
revoke all on function public.m124_guarded_student_create(
  text,text,text,text,text,boolean,text)
  from public,anon,authenticated;
revoke all on function m124_student_private.m124_guarded_student_create(
  text,text,text,text,text,boolean,text)
  from public,anon,authenticated;
grant execute on function public.m124_guarded_student_create(
  text,text,text,text,text,boolean,text) to service_role;
grant execute on function m124_student_private.m124_guarded_student_create(
  text,text,text,text,text,boolean,text) to service_role;

create function public.m125_student_create_with_row(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m125_wrapper$
declare
  v_result jsonb;
  v_row public.students%rowtype;
begin
  v_result:=public.m124_guarded_student_create(
    p_session_digest,p_code,p_name,p_level,p_category,p_display_all,
    p_request_id);
  if v_result is null or jsonb_typeof(v_result)<>'object'
  then raise exception 'M125_INVALID_RESTRICTED_WRITER_RESULT'
    using errcode='23514';end if;
  if v_result->>'success'<>'true' then
    if v_result->>'success'='false'
      and v_result->>'code' in (
        'STAFF_CREATE_DENIED','INVALID_INPUT','STUDENT_DUPLICATE')
    then return v_result;end if;
    raise exception 'M125_UNTRUSTED_DENIAL' using errcode='23514';
  end if;
  if v_result->>'studentId' is null
  then raise exception 'M125_MISSING_SOURCE_ID'
    using errcode='23514';end if;

  select s.* into strict v_row from public.students s
    where s.id=(v_result->>'studentId')::uuid;
  if v_row.code is distinct from p_code
    or v_row.name is distinct from p_name
    or v_row.level is distinct from p_level
    or v_row.category is distinct from p_category
    or v_row.display_all is distinct from p_display_all
    or v_row.is_active is distinct from true
  then raise exception 'M125_SOURCE_ROW_MISMATCH'
    using errcode='23514';end if;
  return v_result||jsonb_build_object(
    'studentRecord',jsonb_build_object(
      'id',v_row.id,'code',v_row.code,'name',v_row.name,
      'level',v_row.level,'category',v_row.category,
      'displayAll',v_row.display_all,'isActive',v_row.is_active,
      'createdAt',v_row.created_at,'updatedAt',v_row.updated_at));
end;
$m125_wrapper$;
revoke all on function public.m125_student_create_with_row(
  text,text,text,text,text,boolean,text)
  from public,anon,authenticated;
grant execute on function public.m125_student_create_with_row(
  text,text,text,text,text,boolean,text) to service_role;

grant select on public.m049_staff_student_scopes to m124_student_owner;
grant update(grant_kind) on public.m049_staff_student_scopes to m124_student_owner;
grant update(code,name,level,category,display_all,is_active,updated_at)
  on public.students to m124_student_owner;
grant update(revision,updated_at) on public.m059_student_write_gates
  to m124_student_owner;
create policy m126_scope_read on public.m049_staff_student_scopes
  for select to m124_student_owner using(true);
create policy m126_scope_lock_only on public.m049_staff_student_scopes
  for update to m124_student_owner using(true) with check(false);
create policy m126_student_update on public.students
  for update to m124_student_owner using(true) with check(true);
create policy m126_gate_update on public.m059_student_write_gates
  for update to m124_student_owner using(true) with check(true);

create table public.m126_student_mutation_audits(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null references public.students(id),
  action text not null check(action in ('update','status')),
  before_state jsonb not null,
  after_state jsonb not null,
  gate_revision bigint not null check(gate_revision>=1),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m126_student_mutation_audits enable row level security;
revoke all on public.m126_student_mutation_audits
  from public,anon,authenticated,service_role;
grant select on public.m126_student_mutation_audits to service_role;
grant insert(request_id,actor_id,student_id,action,before_state,after_state,gate_revision)
  on public.m126_student_mutation_audits to m124_student_owner;
create policy m126_audit_insert on public.m126_student_mutation_audits
  for insert to m124_student_owner with check(true);

set local role m124_student_owner;
create function m124_student_private.m126_guarded_student_mutate(
  p_session_digest text,p_student_id uuid,p_action text,
  p_code text,p_name text,p_level text,p_category text,
  p_display_all boolean,p_is_active boolean,p_expected_revision bigint,
  p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m126_mutate$
declare
  v_actor uuid;
  v_epoch bigint;
  v_before public.students%rowtype;
  v_after public.students%rowtype;
  v_revision bigint;
  v_old_key bigint;
  v_new_key bigint;
  v_old_snapshot jsonb;
  v_new_snapshot jsonb;
  v_old_grant text;
  v_new_grant text;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_action is null or p_action not in ('update','status')
    or p_expected_revision is null or p_expected_revision<0
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'

  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  if p_action='update' then
    if p_code is null or char_length(p_code) not between 1 and 40
      or p_code !~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'
      or p_name is null or char_length(p_name) not between 2 and 100
      or p_name<>btrim(p_name) or p_name ~ '[[:cntrl:]]'
      or p_level is null or p_level not in ('SD','SMP','SMA')
      or p_category is null or p_category not in ('SD','SMP','SMA','Independent')
      or (p_category<>'Independent' and p_level<>p_category)
      or p_display_all is null or p_is_active is not null
    then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  else
    if p_is_active is null or p_code is not null or p_name is not null
      or p_level is not null or p_category is not null
      or p_display_all is not null
    then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  end if;
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g
    on g.staff_id=t.staff_id and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;
  select revision into v_epoch
    from public.m082_master_epoch where id=1 for share;
  if v_epoch is null then
    raise exception 'M126_MASTER_EPOCH_MISSING' using errcode='23514';end if;
  select revision into v_revision
    from public.m059_student_write_gates where student_id=p_student_id for update;
  if not found then return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
  select * into v_before
    from public.students where id=p_student_id for update;
  if not found then return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');end if;
  select grant_kind into v_old_grant
    from public.m124_student_create_grants
    where staff_id=v_actor and category=v_before.category
      and grant_kind='manage' for share;
  if v_old_grant is null then
    return jsonb_build_object('success',false,'code','STAFF_CATEGORY_DENIED');end if;
  if p_action='update' and p_category is distinct from v_before.category then
    select grant_kind into v_new_grant
      from public.m124_student_create_grants
      where staff_id=v_actor and category=p_category
        and grant_kind='manage' for share;
    if v_new_grant is null then
      return jsonb_build_object('success',false,'code','STAFF_CATEGORY_DENIED');end if;
  end if;
  if v_revision<>p_expected_revision then
    return jsonb_build_object('success',false,'code','STALE_REVISION');end if;
  if p_action='status' and v_before.is_active=p_is_active then
    return jsonb_build_object('success',false,'code','NO_CHANGE');end if;
  if p_action='update'
    and v_before.code=p_code and v_before.name=p_name
    and v_before.level=p_level and v_before.category=p_category
    and v_before.display_all=p_display_all
  then return jsonb_build_object('success',false,'code','NO_CHANGE');end if;

  if p_action='update' then
    v_old_key:=pg_catalog.hashtextextended(
      v_before.category||chr(31)||upper(v_before.code),0);
    v_new_key:=pg_catalog.hashtextextended(
      p_category||chr(31)||p_code,0);
    perform pg_catalog.pg_advisory_xact_lock(least(v_old_key,v_new_key));
    if v_new_key<>v_old_key then
      perform pg_catalog.pg_advisory_xact_lock(greatest(v_old_key,v_new_key));
    end if;
  end if;

  if p_action='update' then
    if exists(select 1 from public.students
      where id<>p_student_id and category=p_category
        and lower(code)=lower(p_code))
    then return jsonb_build_object('success',false,'code','STUDENT_DUPLICATE');end if;
    update public.students set
      code=p_code,name=p_name,level=p_level,category=p_category,
      display_all=p_display_all,updated_at=clock_timestamp()
      where id=p_student_id returning * into strict v_after;
  else
    update public.students set
      is_active=p_is_active,updated_at=clock_timestamp()
      where id=p_student_id returning * into strict v_after;
  end if;

  update public.m059_student_write_gates set
    revision=revision+1,updated_at=clock_timestamp()
    where student_id=p_student_id returning revision into strict v_revision;
  v_old_snapshot:=jsonb_build_object(
    'code',v_before.code,'name',v_before.name,'level',v_before.level,
    'category',v_before.category,'displayAll',v_before.display_all,
    'isActive',v_before.is_active);
  v_new_snapshot:=jsonb_build_object(
    'code',v_after.code,'name',v_after.name,'level',v_after.level,
    'category',v_after.category,'displayAll',v_after.display_all,
    'isActive',v_after.is_active);
  insert into public.m126_student_mutation_audits(
    request_id,actor_id,student_id,action,before_state,after_state,gate_revision)
  values(p_request_id,v_actor,p_student_id,p_action,v_old_snapshot,v_new_snapshot,v_revision);

  return jsonb_build_object('success',true,'studentId',p_student_id,
    'actorId',v_actor,'action',p_action,'gateRevision',v_revision,
    'masterEpoch',v_epoch,
    'studentRecord',jsonb_build_object(
      'id',v_after.id,'code',v_after.code,'name',v_after.name,
      'level',v_after.level,'category',v_after.category,
      'displayAll',v_after.display_all,'isActive',v_after.is_active,
      'createdAt',v_after.created_at,'updatedAt',v_after.updated_at));
end;
$m126_mutate$;
reset role;
create function public.m126_guarded_student_mutate(
  p_session_digest text,p_student_id uuid,p_action text,
  p_code text,p_name text,p_level text,p_category text,
  p_display_all boolean,p_is_active boolean,p_expected_revision bigint,
  p_request_id text
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m126_wrapper$
  select m124_student_private.m126_guarded_student_mutate(
    p_session_digest,p_student_id,p_action,p_code,p_name,p_level,p_category,
    p_display_all,p_is_active,p_expected_revision,p_request_id);
$m126_wrapper$;
revoke all on function public.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text)
  from public,anon,authenticated;
revoke all on function m124_student_private.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text)
  from public,anon,authenticated;
grant execute on function public.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text)
  to service_role;
grant execute on function m124_student_private.m126_guarded_student_mutate(
  text,uuid,text,text,text,text,text,boolean,boolean,bigint,text)
  to service_role;

set local role m124_student_owner;
create function m124_student_private.m128_scoped_student_read(
  p_session_digest text,p_student_id uuid
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m128_read$
declare
  v_actor uuid;
  v_epoch bigint;
  v_revision bigint;
  v_student public.students%rowtype;
  v_grant text;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null

  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g
    on g.staff_id=t.staff_id and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active and s.role='academic_admin'
    and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M128_MASTER_EPOCH_MISSING' using errcode='23514';end if;

  select revision into v_revision from public.m059_student_write_gates
    where student_id=p_student_id for share;
  if not found then
    return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');
  end if;
  select * into v_student from public.students
    where id=p_student_id for share;
  if not found then
    return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');
  end if;
  select grant_kind into v_grant
    from public.m124_student_create_grants
    where staff_id=v_actor and category=v_student.category
      and grant_kind='manage' for share;
  if v_grant is null then
    return jsonb_build_object('success',false,'code','STAFF_CATEGORY_DENIED');
  end if;

  return jsonb_build_object(
    'success',true,'actorId',v_actor,'studentId',v_student.id,
    'masterEpoch',v_epoch,'gateRevision',v_revision,
    'studentRecord',jsonb_build_object(
      'id',v_student.id,'code',v_student.code,'name',v_student.name,
      'level',v_student.level,'category',v_student.category,
      'displayAll',v_student.display_all,'isActive',v_student.is_active,
      'createdAt',v_student.created_at,'updatedAt',v_student.updated_at));
end;
$m128_read$;
reset role;
create function public.m128_scoped_student_read(
  p_session_digest text,p_student_id uuid
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m128_wrapper$
  select m124_student_private.m128_scoped_student_read(
    p_session_digest,p_student_id);
$m128_wrapper$;
revoke all on function public.m128_scoped_student_read(text,uuid)
  from public,anon,authenticated;
revoke all on function m124_student_private.m128_scoped_student_read(text,uuid)
  from public,anon,authenticated;
grant execute on function public.m128_scoped_student_read(text,uuid)
  to service_role;
grant execute on function m124_student_private.m128_scoped_student_read(text,uuid)
  to service_role;

set local role m124_student_owner;
create function m124_student_private.m129_scoped_student_list(
  p_session_digest text,p_cursor uuid,p_page_size integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m129_list$
declare
  v_actor uuid;
  v_epoch bigint;
  v_candidates uuid[];
  v_candidate_count integer;
  v_id uuid;
  v_scope text;
  v_grant text;
  v_revision bigint;
  v_student public.students%rowtype;
  v_rows jsonb:='[]'::jsonb;
  v_last uuid;
  v_has_more boolean;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
     or p_page_size is null or p_page_size not between 1 and 50

  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  select t.staff_id into v_actor
    from public.m047_staff_sessions t
    join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    where t.session_digest=p_session_digest
      and t.revoked_at is null and t.expires_at>clock_timestamp()
      and s.active and s.role='academic_admin'
      and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    for share of t,s;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
  select revision into v_epoch from public.m082_master_epoch
    where id=1 for share;
  if v_epoch is null then
    raise exception 'M129_MASTER_EPOCH_MISSING' using errcode='23514';end if;
  select coalesce(array_agg(q.student_id order by q.student_id),array[]::uuid[])
    into v_candidates
    from (
      select g.student_id
      from public.m049_staff_student_scopes g
      join public.students s on s.id=g.student_id
      join public.m124_student_create_grants c
        on c.staff_id=g.staff_id and c.category=s.category
      where g.staff_id=v_actor and g.grant_kind='manage'
        and c.grant_kind='manage'
        and (p_cursor is null or g.student_id>p_cursor)
      order by g.student_id
      limit (p_page_size+1)
    ) q;
  v_candidate_count:=coalesce(array_length(v_candidates,1),0);
  v_has_more:=v_candidate_count>p_page_size;
  for v_id in select unnest(v_candidates) limit p_page_size loop
    select grant_kind into v_scope
      from public.m049_staff_student_scopes
      where staff_id=v_actor and student_id=v_id and grant_kind='manage'
      for share;
    if v_scope is null then
      return jsonb_build_object('success',false,'code','STAFF_SCOPE_CHANGED');end if;
    select revision into v_revision from public.m059_student_write_gates
      where student_id=v_id for share;
    if not found then
      return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
    select * into v_student from public.students
      where id=v_id for share;
    if not found then
      return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');end if;
    select grant_kind into v_grant
      from public.m124_student_create_grants
      where staff_id=v_actor and category=v_student.category
        and grant_kind='manage' for share;
    if v_grant is null then
      return jsonb_build_object('success',false,'code','STAFF_SCOPE_CHANGED');end if;

    v_rows:=v_rows||jsonb_build_array(jsonb_build_object(
      'id',v_student.id,'code',v_student.code,'name',v_student.name,
      'level',v_student.level,'category',v_student.category,
      'isActive',v_student.is_active,'expectedRevision',v_revision));
    v_last:=v_id;
  end loop;

  return jsonb_build_object('success',true,'actorId',v_actor,
    'masterEpoch',v_epoch,'records',v_rows,'hasMore',v_has_more,
    'nextCursor',case when v_has_more then v_last else null end);
end;
$m129_list$;
reset role;
create function public.m129_scoped_student_list(
  p_session_digest text,p_cursor uuid,p_page_size integer
) returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m129_wrapper$
  select m124_student_private.m129_scoped_student_list(
    p_session_digest,p_cursor,p_page_size);
$m129_wrapper$;
revoke all on function public.m129_scoped_student_list(text,uuid,integer)
  from public,anon,authenticated;
revoke all on function m124_student_private.m129_scoped_student_list(text,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.m129_scoped_student_list(text,uuid,integer)
  to service_role;
grant execute on function m124_student_private.m129_scoped_student_list(text,uuid,integer)
  to service_role;

set local role m124_student_owner;
create function m124_student_private.m134_student_bootstrap_for_staff(
  p_session_digest text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m134$
declare v_actor uuid;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
  then return null;end if;
  select t.staff_id into v_actor
    from public.m047_staff_sessions t
    join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    where t.session_digest=p_session_digest
      and t.revoked_at is null and t.expires_at>clock_timestamp()
      and s.active=true and s.role='academic_admin'
      and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
    for share of t,s;
  if v_actor is null then return null;end if;
  return jsonb_build_object('actorId',v_actor,'role','academic_admin');
end;
$m134$;
reset role;
create function public.m134_student_bootstrap_for_staff(p_session_digest text)
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m134_wrapper$
  select m124_student_private.m134_student_bootstrap_for_staff(p_session_digest);
$m134_wrapper$;
revoke all on function public.m134_student_bootstrap_for_staff(text)
  from public,anon,authenticated;
revoke all on function m124_student_private.m134_student_bootstrap_for_staff(text)
  from public,anon,authenticated;
grant execute on function public.m134_student_bootstrap_for_staff(text) to service_role;
grant execute on function m124_student_private.m134_student_bootstrap_for_staff(text) to service_role;

create role m136_maintenance_owner nologin nosuperuser nobypassrls noinherit;
create schema m136_maintenance_private authorization m136_maintenance_owner;
revoke all on schema m136_maintenance_private from public,anon,authenticated,service_role;
set local role m136_maintenance_owner;
create table m136_maintenance_private.student_write_control(
  singleton boolean primary key check(singleton),
  writes_open boolean not null
);
insert into m136_maintenance_private.student_write_control(singleton,writes_open)
  values(true,false);
revoke all on table m136_maintenance_private.student_write_control from public,anon,authenticated,service_role;
create function m136_maintenance_private.enforce_student_write_barrier()
returns trigger language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
declare v_open boolean;
begin
  select writes_open into v_open
    from m136_maintenance_private.student_write_control
    where singleton=true for share;
  if v_open is distinct from true then
    raise exception 'M136_STUDENT_WRITES_BLOCKED' using errcode='55000';
  end if;
  return null;
end;
$fn$;
revoke all on function m136_maintenance_private.enforce_student_write_barrier()
  from public,anon,authenticated,service_role;
reset role;
create trigger m136_student_write_barrier
before insert or update or delete or truncate on public.students
for each statement execute function m136_maintenance_private.enforce_student_write_barrier();
alter table public.students enable always trigger m136_student_write_barrier;

-- Separate master barrier: closing does not need the global epoch or source rows.
set local role m136_maintenance_owner;
create table m136_maintenance_private.master_write_control(singleton boolean primary key check(singleton),writes_open boolean not null);
insert into m136_maintenance_private.master_write_control values(true,false);
alter table m136_maintenance_private.master_write_control enable row level security;
revoke all on m136_maintenance_private.master_write_control from public,anon,authenticated,service_role;
create function m136_maintenance_private.enforce_master_write_barrier()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare v_open boolean;
begin
 select writes_open into v_open from m136_maintenance_private.master_write_control where singleton for share;
 if v_open is distinct from true then raise exception 'M143B_MASTER_WRITES_BLOCKED' using errcode='55000';end if;
 return null;
end;$fn$;
revoke all on function m136_maintenance_private.enforce_master_write_barrier() from public,anon,authenticated,service_role;
reset role;
create trigger m143_master_write_barrier before insert or update or delete or truncate on public.teachers for each statement execute function m136_maintenance_private.enforce_master_write_barrier();
create trigger m143_master_write_barrier before insert or update or delete or truncate on public.subjects for each statement execute function m136_maintenance_private.enforce_master_write_barrier();
alter table public.teachers enable always trigger m143_master_write_barrier;
alter table public.subjects enable always trigger m143_master_write_barrier;
alter table m136_maintenance_private.student_write_control enable row level security;
revoke create on schema m108_master_private from m108_master_owner;
revoke create on schema m124_student_private from m124_student_owner;

