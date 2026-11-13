-- M-140 CI-ONLY. NEVER DEPLOY to school Supabase or hosted environments.
-- Requires M-138 and M-136. No seed, test helper, session issue or hold argument.
begin;
create role m140_counselor_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create schema m140_counselor_private;
revoke all on schema m140_counselor_private from public,anon,authenticated,service_role;
grant usage on schema m140_counselor_private to service_role,m140_counselor_owner;
grant usage on schema public to m140_counselor_owner;
create table m140_counselor_private.control(singleton boolean primary key check(singleton),writes_open boolean not null);
insert into m140_counselor_private.control values(true,false);
-- Independent authorization, not an academic_admin session or browser-supplied teacher ID.
alter table public.teachers add column m140_counselor_epoch bigint not null default 0 check(m140_counselor_epoch>=0);
create function m140_counselor_private.bump_teacher_epoch()
returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
begin
 if new.is_active is distinct from old.is_active or new.code is distinct from old.code then
  new.m140_counselor_epoch:=old.m140_counselor_epoch+1;
 else new.m140_counselor_epoch:=old.m140_counselor_epoch;end if;
 return new;
end;
$fn$;
revoke all on function m140_counselor_private.bump_teacher_epoch() from public,anon,authenticated,service_role;
create trigger m140_teacher_epoch before update on public.teachers
 for each row execute function m140_counselor_private.bump_teacher_epoch();
create table m140_counselor_private.sessions(
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 teacher_id uuid not null references public.teachers(id),
 auth_epoch bigint not null check(auth_epoch>=0),
 expires_at timestamptz not null,revoked_at timestamptz
);
create table m140_counselor_private.grants(
 teacher_id uuid not null references public.teachers(id),
 student_id uuid not null references public.students(id),
 report_month date not null check(report_month=date_trunc('month',report_month)::date),
 enabled boolean not null default false,
 primary key(teacher_id,student_id,report_month)
);
create table public.m140_counselor_write_audits(
 request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
 actor_teacher_id uuid not null references public.teachers(id),
 report_id uuid not null references public.counselor_reports(id),
 student_id uuid not null references public.students(id),
 report_month date not null,action text not null check(action in ('created','edited','submitted')),
 report_version integer not null check(report_version>0),gate_revision bigint not null check(gate_revision>0),
 created_at timestamptz not null default clock_timestamp()
);
-- Close direct source and event fabrication; retain SELECT for existing readers.
revoke insert,update,delete,truncate,references,trigger on public.counselor_reports,public.counselor_report_events from service_role;
revoke execute on function public.counselor_write_report(uuid,text,jsonb),
 public.admin_review_counselor_report(uuid,text,integer,text) from public,anon,authenticated,service_role;
do $old$
begin
 if to_regprocedure('public.m054_reopen_submitted_counselor_candidate(uuid,uuid,integer,text)') is not null then
  execute 'revoke execute on function public.m054_reopen_submitted_counselor_candidate(uuid,uuid,integer,text) from public,anon,authenticated,service_role';
 end if;
end;
$old$;

alter table m140_counselor_private.control enable row level security;
grant select,update(writes_open) on m140_counselor_private.control to m140_counselor_owner;
create policy m140_control_read on m140_counselor_private.control for select to m140_counselor_owner using(true);
create policy m140_control_lock_only on m140_counselor_private.control for update to m140_counselor_owner using(true) with check(false);

alter table m140_counselor_private.sessions enable row level security;
grant select,update(revoked_at) on m140_counselor_private.sessions to m140_counselor_owner;
create policy m140_session_read on m140_counselor_private.sessions for select to m140_counselor_owner using(true);
create policy m140_session_lock_only on m140_counselor_private.sessions for update to m140_counselor_owner using(true) with check(false);

alter table m140_counselor_private.grants enable row level security;
grant select,update(enabled) on m140_counselor_private.grants to m140_counselor_owner;
create policy m140_grant_read on m140_counselor_private.grants for select to m140_counselor_owner using(true);
create policy m140_grant_lock_only on m140_counselor_private.grants for update to m140_counselor_owner using(true) with check(false);

alter table public.teachers enable row level security;
grant select,update(is_active) on public.teachers to m140_counselor_owner;
create policy m140_teacher_read on public.teachers for select to m140_counselor_owner using(true);
create policy m140_teacher_lock_only on public.teachers for update to m140_counselor_owner using(true) with check(false);

alter table public.students enable row level security;
grant select,update(is_active) on public.students to m140_counselor_owner;
create policy m140_student_read on public.students for select to m140_counselor_owner using(true);
create policy m140_student_lock_only on public.students for update to m140_counselor_owner using(true) with check(false);

alter table public.m082_master_epoch enable row level security;
grant select,update(revision) on public.m082_master_epoch to m140_counselor_owner;
create policy m140_epoch_read on public.m082_master_epoch for select to m140_counselor_owner using(true);
create policy m140_epoch_lock_only on public.m082_master_epoch for update to m140_counselor_owner using(true) with check(false);

revoke all on m140_counselor_private.control,m140_counselor_private.sessions,m140_counselor_private.grants,public.m140_counselor_write_audits from public,anon,authenticated,service_role;
grant select on public.m140_counselor_write_audits to service_role;
grant select on public.counselor_reports,public.m059_student_write_gates to m140_counselor_owner;
grant insert(student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan)
 on public.counselor_reports to m140_counselor_owner;
grant update(behavior_description,follow_up_plan,status,revision_note,version,updated_at)
 on public.counselor_reports to m140_counselor_owner;
grant update(revision,updated_at) on public.m059_student_write_gates to m140_counselor_owner;
grant insert(report_id,actor_role,actor_teacher_id,action,report_version) on public.counselor_report_events to m140_counselor_owner;
grant insert(request_id,actor_teacher_id,report_id,student_id,report_month,action,report_version,gate_revision)
 on public.m140_counselor_write_audits to m140_counselor_owner;
alter table public.m140_counselor_write_audits enable row level security;
create policy m140_report_read on public.counselor_reports for select to m140_counselor_owner using(true);
create policy m140_report_create on public.counselor_reports for insert to m140_counselor_owner with check(status='draft' and version=1);
create policy m140_report_update on public.counselor_reports for update to m140_counselor_owner
 using(status in ('draft','revision_requested')) with check(status in ('draft','submitted'));
create policy m140_gate_read on public.m059_student_write_gates for select to m140_counselor_owner using(true);
create policy m140_gate_update on public.m059_student_write_gates for update to m140_counselor_owner using(true) with check(true);
create policy m140_event_append on public.counselor_report_events for insert to m140_counselor_owner
 with check(actor_role='counselor' and actor_teacher_id is not null and action in ('created','edited','submitted'));
create policy m140_audit_append on public.m140_counselor_write_audits for insert to m140_counselor_owner with check(true);
-- Schema is operator-owned; grant CREATE only while defining the restricted function.
grant create on schema m140_counselor_private to m140_counselor_owner;
set local role m140_counselor_owner;
create function m140_counselor_private.m140_guarded_counselor_write(
 p_session_digest text,p_action text,p_payload jsonb,p_request_id text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare
 v_teacher uuid;v_auth_epoch bigint;v_student uuid;v_month date;v_report_id uuid;
 v_expected integer;v_description text;v_plan text;v_keys text;v_open boolean;
 v_gate bigint;v_epoch bigint;v_event text;v_report public.counselor_reports%rowtype;
begin
 if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
  or p_action is null or p_action not in ('create','edit','submit')
  or p_payload is null or jsonb_typeof(p_payload) is distinct from 'object'
  or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
 then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 select string_agg(k,',' order by k) into v_keys from jsonb_object_keys(p_payload) k;
 if v_keys is distinct from (case p_action when 'create' then 'behaviorDescription,followUpPlan,month,studentId'
  when 'edit' then 'behaviorDescription,expectedVersion,followUpPlan,reportId'
  else 'expectedVersion,reportId' end)
 then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 begin
  if p_action='create' then
   if jsonb_typeof(p_payload->'studentId') is distinct from 'string' or jsonb_typeof(p_payload->'month') is distinct from 'string'
    or p_payload->>'studentId' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    or p_payload->>'month' !~ '^[0-9]{4}-(0[1-9]|1[0-2])-01$' then raise exception 'M140_BAD_INPUT';end if;
   v_student:=(p_payload->>'studentId')::uuid;v_month:=(p_payload->>'month')::date;
  else
   if jsonb_typeof(p_payload->'reportId') is distinct from 'string'
    or p_payload->>'reportId' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    or jsonb_typeof(p_payload->'expectedVersion') is distinct from 'number'
    or p_payload->>'expectedVersion' !~ '^[1-9][0-9]{0,9}$' then raise exception 'M140_BAD_INPUT';end if;
   v_report_id:=(p_payload->>'reportId')::uuid;v_expected:=(p_payload->>'expectedVersion')::integer;
   if v_expected>=2147483647 then raise exception 'M140_BAD_INPUT';end if;
  end if;
  if p_action<>'submit' then
   if jsonb_typeof(p_payload->'behaviorDescription') is distinct from 'string' or jsonb_typeof(p_payload->'followUpPlan') is distinct from 'string' then raise exception 'M140_BAD_INPUT';end if;
   v_description:=btrim(p_payload->>'behaviorDescription');v_plan:=btrim(p_payload->>'followUpPlan');
   if char_length(v_description)>4000 or char_length(v_plan)>4000 then raise exception 'M140_BAD_INPUT';end if;
  end if;
 exception when others then return jsonb_build_object('success',false,'code','INVALID_INPUT');end;
 -- Independent maintenance row; close waits for admitted writes to finish.
 select writes_open into v_open from m140_counselor_private.control where singleton for share;
 if v_open is distinct from true then return jsonb_build_object('success',false,'code','COUNSELOR_WRITES_BLOCKED');end if;
 select teacher_id,auth_epoch into v_teacher,v_auth_epoch from m140_counselor_private.sessions
  where digest=p_session_digest and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 -- Resolve report to authoritative owner/student/month; immutable identity columns.
 if p_action<>'create' then
  select student_id,report_month into v_student,v_month from public.counselor_reports
   where id=v_report_id and counselor_teacher_id=v_teacher;
  if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 end if;
 perform 1 from m140_counselor_private.grants where teacher_id=v_teacher and student_id=v_student and report_month=v_month and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 -- Shared master epoch BEFORE teacher/student locks, then existing student gate.
 select revision into v_epoch from public.m082_master_epoch where id=1 for share;
 if not found then raise exception 'M140_MASTER_EPOCH_MISSING';end if;
 select revision into v_gate from public.m059_student_write_gates where student_id=v_student for update;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 perform 1 from public.teachers where id=v_teacher and is_active and m140_counselor_epoch=v_auth_epoch for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 perform 1 from public.students where id=v_student and is_active for share;
 if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
 if p_action='create' then
  insert into public.counselor_reports(student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan)
  values(v_student,v_teacher,v_month,v_description,v_plan) on conflict(student_id,report_month) do nothing returning * into v_report;
  if not found then return jsonb_build_object('success',false,'code','REPORT_ALREADY_EXISTS');end if;
  v_event:='created';
 else
  -- Locked student gate serializes the row transition; read immutable status
  -- before FOR UPDATE because the narrow RLS policy forbids locking verified/submitted.
  select * into v_report from public.counselor_reports where id=v_report_id and counselor_teacher_id=v_teacher and student_id=v_student and report_month=v_month;
  if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
  if v_report.version<>v_expected then return jsonb_build_object('success',false,'code','VERSION_CONFLICT');end if;
  if v_report.status not in ('draft','revision_requested') then return jsonb_build_object('success',false,'code','REPORT_LOCKED');end if;
  select * into v_report from public.counselor_reports where id=v_report_id and counselor_teacher_id=v_teacher and student_id=v_student and report_month=v_month for update;
  if not found then return jsonb_build_object('success',false,'code','COUNSELOR_SCOPE_DENIED');end if;
  if v_report.version<>v_expected then return jsonb_build_object('success',false,'code','VERSION_CONFLICT');end if;
  if v_report.status not in ('draft','revision_requested') then return jsonb_build_object('success',false,'code','REPORT_LOCKED');end if;
  if p_action='edit' then
   update public.counselor_reports set behavior_description=v_description,follow_up_plan=v_plan,status='draft',revision_note='',version=version+1,updated_at=clock_timestamp()
    where id=v_report_id and version=v_expected returning * into strict v_report;
   v_event:='edited';
  else
   if btrim(v_report.behavior_description)='' or btrim(v_report.follow_up_plan)='' then return jsonb_build_object('success',false,'code','REQUIRED_NOTES_MISSING');end if;
   update public.counselor_reports set status='submitted',revision_note='',version=version+1,updated_at=clock_timestamp()
    where id=v_report_id and version=v_expected returning * into strict v_report;
   v_event:='submitted';
  end if;
 end if;
 update public.m059_student_write_gates set revision=revision+1,updated_at=clock_timestamp() where student_id=v_student returning revision into strict v_gate;
 insert into public.counselor_report_events(report_id,actor_role,actor_teacher_id,action,report_version)
  values(v_report.id,'counselor',v_teacher,v_event,v_report.version);
 -- A duplicate request audit ID rolls back source, gate and BOTH audits atomically.
 insert into public.m140_counselor_write_audits(request_id,actor_teacher_id,report_id,student_id,report_month,action,report_version,gate_revision)
  values(p_request_id,v_teacher,v_report.id,v_student,v_month,v_event,v_report.version,v_gate);
 return jsonb_build_object('success',true,'gateRevision',v_gate,'data',jsonb_build_object(
  'id',v_report.id,'studentId',v_student,'month',to_char(v_month,'YYYY-MM'),'status',v_report.status,'version',v_report.version,
  'behaviorDescription',v_report.behavior_description,'followUpPlan',v_report.follow_up_plan,'revisionNote',v_report.revision_note,'updatedAt',v_report.updated_at));
end;
$fn$;
reset role;
revoke create on schema m140_counselor_private from m140_counselor_owner;
create function public.m140_guarded_counselor_write(p_session_digest text,p_action text,p_payload jsonb,p_request_id text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m140_counselor_private.m140_guarded_counselor_write(p_session_digest,p_action,p_payload,p_request_id);
$fn$;
revoke all on function public.m140_guarded_counselor_write(text,text,jsonb,text),m140_counselor_private.m140_guarded_counselor_write(text,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.m140_guarded_counselor_write(text,text,jsonb,text),m140_counselor_private.m140_guarded_counselor_write(text,text,jsonb,text) to service_role;
do $check$
declare t text;r text;act text;f text;
begin
 foreach t in array array['public.counselor_reports','public.counselor_report_events','public.m140_counselor_write_audits','m140_counselor_private.control','m140_counselor_private.sessions','m140_counselor_private.grants'] loop
  foreach r in array array['service_role','anon','authenticated'] loop
   foreach act in array array['INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,act) then raise exception 'M140_RAW_COLUMN_GRANT: % % %',r,t,act;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M140_RAW_DML: % %',r,t;end if;
   if (r<>'service_role' or t like 'm140_counselor_private.%') and has_any_column_privilege(r,t,'SELECT') then raise exception 'M140_RAW_READ: % %',r,t;end if;
  end loop;
 end loop;
 foreach f in array array['public.counselor_write_report(uuid,text,jsonb)','public.admin_review_counselor_report(uuid,text,integer,text)'] loop
  if has_function_privilege('service_role',f,'EXECUTE') then raise exception 'M140_LEGACY_EXECUTE';end if;
 end loop;
 if not exists(select 1 from pg_roles where rolname='m140_counselor_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit)
  or pg_has_role('service_role','m140_counselor_owner','MEMBER')
  or has_schema_privilege('service_role','m140_counselor_private','CREATE')
  or has_schema_privilege('m140_counselor_owner','m140_counselor_private','CREATE')
  or has_column_privilege('m140_counselor_owner','public.counselor_reports','student_id','UPDATE')
  or has_column_privilege('m140_counselor_owner','public.counselor_reports','verified_at','UPDATE')
  or has_any_column_privilege('m140_counselor_owner','public.student_report_draft_archives','INSERT')
  or has_any_column_privilege('m140_counselor_owner','public.counselor_report_events','UPDATE')
  or has_any_column_privilege('m140_counselor_owner','public.m140_counselor_write_audits','UPDATE')
  or not exists(select 1 from pg_proc p join pg_roles o on o.oid=p.proowner where p.oid='m140_counselor_private.m140_guarded_counselor_write(text,text,jsonb,text)'::regprocedure and p.prosecdef and o.rolname='m140_counselor_owner')
  or exists(select 1 from pg_proc where oid='public.m140_guarded_counselor_write(text,text,jsonb,text)'::regprocedure and prosecdef)
  or has_function_privilege('anon','public.m140_guarded_counselor_write(text,text,jsonb,text)','EXECUTE')
  or has_function_privilege('authenticated','public.m140_guarded_counselor_write(text,text,jsonb,text)','EXECUTE')
 then raise exception 'M140_OWNER_BOUNDARY';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
