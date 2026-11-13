-- M-143E3A: scoped student recap and raw source read closure. Candidate only.
revoke select on public.students,public.teachers,public.subjects,public.journals,public.journal_students,public.journal_audit_logs,public.counselor_reports,public.counselor_report_events from public,anon,authenticated,service_role;
create role m143_recap_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_recap_private;
revoke all on schema m143_recap_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_recap_private to m143_recap_owner;
grant usage on schema m143_recap_private to service_role;
grant usage on schema public,m042_audit_prototype to m143_recap_owner;
grant select,update(revoked_at) on public.m047_staff_sessions to m143_recap_owner;
grant select(id,role,active,m047_auth_epoch),update(active) on m042_audit_prototype.staff_identities to m143_recap_owner;
grant select,update(grant_kind) on public.m049_staff_student_scopes to m143_recap_owner;
grant select,update(revision) on public.m082_master_epoch,public.m059_student_write_gates to m143_recap_owner;
grant select(id) on public.students to m143_recap_owner;
grant select(id,name) on public.teachers,public.subjects to m143_recap_owner;
grant select(id,teacher_id,subject_id,journal_date,material,sheet_sync_revision) on public.journals to m143_recap_owner;
grant select(journal_id,student_id,attendance,attendance_note,score,academic_note,attitude_note) on public.journal_students to m143_recap_owner;
create policy m143_recap_read_0 on public.m047_staff_sessions for select to m143_recap_owner using(true);
create policy m143_recap_lock_0 on public.m047_staff_sessions for update to m143_recap_owner using(true) with check(false);
create policy m143_recap_read_1 on m042_audit_prototype.staff_identities for select to m143_recap_owner using(true);
create policy m143_recap_lock_1 on m042_audit_prototype.staff_identities for update to m143_recap_owner using(true) with check(false);
create policy m143_recap_read_2 on public.m049_staff_student_scopes for select to m143_recap_owner using(true);
create policy m143_recap_lock_2 on public.m049_staff_student_scopes for update to m143_recap_owner using(true) with check(false);
create policy m143_recap_read_3 on public.m082_master_epoch for select to m143_recap_owner using(true);
create policy m143_recap_lock_3 on public.m082_master_epoch for update to m143_recap_owner using(true) with check(false);
create policy m143_recap_read_4 on public.m059_student_write_gates for select to m143_recap_owner using(true);
create policy m143_recap_lock_4 on public.m059_student_write_gates for update to m143_recap_owner using(true) with check(false);
create policy m143_recap_read_5 on public.students for select to m143_recap_owner using(true);
create policy m143_recap_read_6 on public.teachers for select to m143_recap_owner using(true);
create policy m143_recap_read_7 on public.subjects for select to m143_recap_owner using(true);
create policy m143_recap_read_8 on public.journals for select to m143_recap_owner using(true);
create policy m143_recap_read_9 on public.journal_students for select to m143_recap_owner using(true);

set local role m143_recap_owner;
create function m143_recap_private.read_student(p_digest text,p_student uuid,p_month date,p_cursor uuid,p_gate bigint,p_epoch bigint)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid;expiry timestamptz;g bigint;e bigint;item record;rows jsonb:='[]'::jsonb;last_id uuid;n integer:=0;more boolean:=false;
 denied jsonb:=jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_student is null or p_month is null or p_month<>date_trunc('month',p_month)::date or p_month<date '1900-01-01' or p_month>date '9999-12-01'
 or (p_cursor is null and (p_gate is not null or p_epoch is not null)) or (p_cursor is not null and (p_gate is null or p_epoch is null or p_gate<0 or p_epoch<0)) then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 select t.staff_id,t.expires_at into actor,expiry from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id join public.m049_staff_student_scopes sc on sc.staff_id=t.staff_id and sc.student_id=p_student and sc.grant_kind='manage'
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp() and s.active and s.role='academic_admin' and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch for share of t,s,sc;
 if actor is null then return denied;end if;
 select revision into e from public.m082_master_epoch where id=1 for share;
 select revision into g from public.m059_student_write_gates where student_id=p_student for share;
 if e is null or g is null or expiry<=clock_timestamp() then return denied;end if;
 if p_cursor is not null and (g<>p_gate or e<>p_epoch) then return jsonb_build_object('success',false,'code','RECAP_CHANGED');end if;
 -- Only one student's membership, no other students or global totals.
 for item in select j.id,j.journal_date,j.material,j.sheet_sync_revision,t.name as teacher,sub.name as subject,js.attendance,js.attendance_note,js.score,js.academic_note,js.attitude_note
 from public.journal_students js join public.journals j on j.id=js.journal_id join public.teachers t on t.id=j.teacher_id join public.subjects sub on sub.id=j.subject_id
 where js.student_id=p_student and j.journal_date>=p_month and j.journal_date<(p_month+interval '1 month')::date and (p_cursor is null or j.id>p_cursor)
 order by j.id limit 51
 loop
  if n=50 then more:=true;exit;end if;
  rows:=rows||jsonb_build_array(jsonb_build_object('journalId',item.id,'date',to_char(item.journal_date,'YYYY-MM-DD'),'teacher',item.teacher,'subject',item.subject,'material',item.material,'revision',item.sheet_sync_revision,'attendance',item.attendance,'attendanceNote',coalesce(item.attendance_note,''),'score',item.score,'academicNote',coalesce(item.academic_note,''),'attitudeNote',coalesce(item.attitude_note,'')));
  last_id:=item.id;n:=n+1;
 end loop;
 if expiry<=clock_timestamp() then return denied;end if;
 if octet_length(rows::text)>900000 then return jsonb_build_object('success',false,'code','RECAP_TOO_LARGE');end if;
 return jsonb_build_object('success',true,'studentId',p_student,'month',to_char(p_month,'YYYY-MM'),'gateRevision',g,'masterEpoch',e,'rows',rows,'hasMore',more,'nextCursor',case when more then last_id else null end);
end;$fn$;
reset role;
revoke create on schema m143_recap_private from m143_recap_owner;
create function public.m143_student_recap(p_digest text,p_student uuid,p_month date,p_cursor uuid,p_gate bigint,p_epoch bigint)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_recap_private.read_student(p_digest,p_student,p_month,p_cursor,p_gate,p_epoch);
$fn$;
revoke all on function public.m143_student_recap(text,uuid,date,uuid,bigint,bigint),m143_recap_private.read_student(text,uuid,date,uuid,bigint,bigint) from public,anon,authenticated,service_role;
grant execute on function public.m143_student_recap(text,uuid,date,uuid,bigint,bigint),m143_recap_private.read_student(text,uuid,date,uuid,bigint,bigint) to service_role;

-- Preserve atomic returned row without restoring raw service_role reads.
grant create on schema m108_master_private to m108_master_owner;
set local role m108_master_owner;
create function m108_master_private.m113_master_write_with_row(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m113$
declare
  v_result jsonb;
  v_row jsonb;
  v_id uuid;
begin
  v_result:=m108_master_private.m107_guarded_master_write(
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
reset role;
revoke create on schema m108_master_private from m108_master_owner;
create or replace function public.m113_master_write_with_row(
  p_session_digest text,p_resource text,p_operation text,
  p_master_id uuid,p_code text,p_name text,p_active boolean,
  p_expected_epoch bigint,p_request_id text
) returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m108_master_private.m113_master_write_with_row(p_session_digest,p_resource,p_operation,p_master_id,p_code,p_name,p_active,p_expected_epoch,p_request_id);
$fn$;
revoke all on function m108_master_private.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text),public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text) from public,anon,authenticated,service_role;
grant execute on function m108_master_private.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text),public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text) to service_role;

-- Preserve atomic returned row without restoring raw service_role reads.
grant create on schema m124_student_private to m124_student_owner;
set local role m124_student_owner;
create function m124_student_private.m125_student_create_with_row(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m125_wrapper$
declare
  v_result jsonb;
  v_row public.students%rowtype;
begin
  v_result:=m124_student_private.m124_guarded_student_create(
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
reset role;
revoke create on schema m124_student_private from m124_student_owner;
create or replace function public.m125_student_create_with_row(
  p_session_digest text,p_code text,p_name text,p_level text,
  p_category text,p_display_all boolean,p_request_id text
) returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m124_student_private.m125_student_create_with_row(p_session_digest,p_code,p_name,p_level,p_category,p_display_all,p_request_id);
$fn$;
revoke all on function m124_student_private.m125_student_create_with_row(text,text,text,text,text,boolean,text),public.m125_student_create_with_row(text,text,text,text,text,boolean,text) from public,anon,authenticated,service_role;
grant execute on function m124_student_private.m125_student_create_with_row(text,text,text,text,text,boolean,text),public.m125_student_create_with_row(text,text,text,text,text,boolean,text) to service_role;
