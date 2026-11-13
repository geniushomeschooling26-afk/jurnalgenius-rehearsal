-- M-143E1 clean candidate: scoped teacher account administration and exact assignment CAS.
-- No operator enrollment, passwords, test delays or hosted changes in this pack.
create role m143_teacher_admin_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_teacher_admin_private;
revoke all on schema m143_teacher_admin_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_teacher_admin_private to m143_teacher_admin_owner;
grant usage on schema m143_teacher_admin_private to service_role;
grant usage on schema public,m042_audit_prototype,m143_teacher_private to m143_teacher_admin_owner;
create table m143_teacher_admin_private.control(singleton boolean primary key check(singleton),enabled boolean not null default false);
insert into m143_teacher_admin_private.control values(true,false);
create table m143_teacher_admin_private.teacher_scopes(
 staff_id uuid not null references m042_audit_prototype.staff_identities(id),
 teacher_id uuid not null references public.teachers(id),
 enabled boolean not null default false,primary key(staff_id,teacher_id)
);
create table m143_teacher_admin_private.subject_scopes(
 staff_id uuid not null,teacher_id uuid not null,subject_id uuid not null references public.subjects(id),
 enabled boolean not null default false,primary key(staff_id,teacher_id,subject_id),
 foreign key(staff_id,teacher_id) references m143_teacher_admin_private.teacher_scopes(staff_id,teacher_id)
);
alter table m143_teacher_private.accounts add column admin_revision integer not null default 0 check(admin_revision>=0);
alter table m143_teacher_private.assignments add column admin_revision integer not null default 0 check(admin_revision>=0);
create table public.m143_teacher_admin_audits(
 request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
 actor_id uuid not null references m042_audit_prototype.staff_identities(id),
 teacher_id uuid not null references public.teachers(id),student_id uuid references public.students(id),subject_id uuid references public.subjects(id),report_month date,
 action text not null check(action in ('provision','reset','status','assignment')),
 previous_revision integer not null,new_revision integer not null check(new_revision=previous_revision+1),
 previous_enabled boolean,new_enabled boolean not null,
 created_at timestamptz not null default clock_timestamp(),
 check((action='assignment')=(student_id is not null and subject_id is not null and report_month is not null)),
 check((action='assignment') or (student_id is null and subject_id is null and report_month is null))
);
alter table m143_teacher_admin_private.control enable row level security;
alter table m143_teacher_admin_private.teacher_scopes enable row level security;
alter table m143_teacher_admin_private.subject_scopes enable row level security;
alter table public.m143_teacher_admin_audits enable row level security;
revoke all on m143_teacher_admin_private.control,m143_teacher_admin_private.teacher_scopes,m143_teacher_admin_private.subject_scopes,public.m143_teacher_admin_audits from public,anon,authenticated,service_role;
grant select,update(enabled) on m143_teacher_admin_private.control,m143_teacher_admin_private.teacher_scopes,m143_teacher_admin_private.subject_scopes to m143_teacher_admin_owner;
create policy m143ta_control_read on m143_teacher_admin_private.control for select to m143_teacher_admin_owner using(true);
create policy m143ta_control_lock on m143_teacher_admin_private.control for update to m143_teacher_admin_owner using(true) with check(false);
create policy m143ta_teacher_scope_read on m143_teacher_admin_private.teacher_scopes for select to m143_teacher_admin_owner using(true);
create policy m143ta_teacher_scope_lock on m143_teacher_admin_private.teacher_scopes for update to m143_teacher_admin_owner using(true) with check(false);
create policy m143ta_subject_scope_read on m143_teacher_admin_private.subject_scopes for select to m143_teacher_admin_owner using(true);
create policy m143ta_subject_scope_lock on m143_teacher_admin_private.subject_scopes for update to m143_teacher_admin_owner using(true) with check(false);
grant select,update(revoked_at) on public.m047_staff_sessions to m143_teacher_admin_owner;
create policy m143ta_staff_session_read on public.m047_staff_sessions for select to m143_teacher_admin_owner using(true);
create policy m143ta_staff_session_lock on public.m047_staff_sessions for update to m143_teacher_admin_owner using(true) with check(false);
grant select(id,active,role,m047_auth_epoch),update(active) on m042_audit_prototype.staff_identities to m143_teacher_admin_owner;
create policy m143ta_staff_read on m042_audit_prototype.staff_identities for select to m143_teacher_admin_owner using(true);
create policy m143ta_staff_lock on m042_audit_prototype.staff_identities for update to m143_teacher_admin_owner using(true) with check(false);
grant select,update(grant_kind) on public.m049_staff_student_scopes to m143_teacher_admin_owner;
create policy m143ta_student_scope_read on public.m049_staff_student_scopes for select to m143_teacher_admin_owner using(true);
create policy m143ta_student_scope_lock on public.m049_staff_student_scopes for update to m143_teacher_admin_owner using(true) with check(false);
grant select,update(revision) on public.m082_master_epoch,public.m059_student_write_gates to m143_teacher_admin_owner;
create policy m143ta_epoch_read on public.m082_master_epoch for select to m143_teacher_admin_owner using(true);
create policy m143ta_epoch_lock on public.m082_master_epoch for update to m143_teacher_admin_owner using(true) with check(false);
create policy m143ta_gate_read on public.m059_student_write_gates for select to m143_teacher_admin_owner using(true);
create policy m143ta_gate_lock on public.m059_student_write_gates for update to m143_teacher_admin_owner using(true) with check(false);
grant select(id,is_active),update(is_active) on public.teachers,public.students,public.subjects to m143_teacher_admin_owner;
create policy m143ta_teacher_read on public.teachers for select to m143_teacher_admin_owner using(true);
create policy m143ta_teacher_lock on public.teachers for update to m143_teacher_admin_owner using(true) with check(false);
create policy m143ta_student_read on public.students for select to m143_teacher_admin_owner using(true);
create policy m143ta_student_lock on public.students for update to m143_teacher_admin_owner using(true) with check(false);
create policy m143ta_subject_read on public.subjects for select to m143_teacher_admin_owner using(true);
create policy m143ta_subject_lock on public.subjects for update to m143_teacher_admin_owner using(true) with check(false);
grant select(login,teacher_id,enabled,admin_revision),insert(login,teacher_id,password_hash,enabled),update(password_hash,enabled,admin_revision) on m143_teacher_private.accounts to m143_teacher_admin_owner;
create policy m143ta_account_read on m143_teacher_private.accounts for select to m143_teacher_admin_owner using(true);
create policy m143ta_account_create on m143_teacher_private.accounts for insert to m143_teacher_admin_owner with check(not enabled);
create policy m143ta_account_update on m143_teacher_private.accounts for update to m143_teacher_admin_owner using(true) with check(true);
grant select,insert(teacher_id,student_id,subject_id,report_month,enabled),update(enabled,admin_revision) on m143_teacher_private.assignments to m143_teacher_admin_owner;
create policy m143ta_assignment_read on m143_teacher_private.assignments for select to m143_teacher_admin_owner using(true);
create policy m143ta_assignment_create on m143_teacher_private.assignments for insert to m143_teacher_admin_owner with check(enabled);
create policy m143ta_assignment_update on m143_teacher_private.assignments for update to m143_teacher_admin_owner using(true) with check(true);
grant insert(request_id,actor_id,teacher_id,student_id,subject_id,report_month,action,previous_revision,new_revision,previous_enabled,new_enabled) on public.m143_teacher_admin_audits to m143_teacher_admin_owner;
create policy m143ta_audit_append on public.m143_teacher_admin_audits for insert to m143_teacher_admin_owner with check(true);

set local role m143_teacher_admin_owner;
create function m143_teacher_admin_private.manage(
 p_digest text,p_action text,p_teacher uuid,p_student uuid,p_subject uuid,p_month date,p_login text,p_hash text,p_enabled boolean,p_expected integer,p_request text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid;expiry timestamptz;account_login text;account_enabled boolean;account_rev integer;
 old_enabled boolean;old_rev integer;new_enabled boolean;new_rev integer;
 denied jsonb:=jsonb_build_object('success',false,'code','TEACHER_ADMIN_SCOPE_DENIED');
 invalid jsonb:=jsonb_build_object('success',false,'code','INVALID_INPUT');
 stale jsonb:=jsonb_build_object('success',false,'code','STALE_REVISION');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_teacher is null or p_action is null or p_action not in ('read_account','read_assignment','provision','reset','status','assignment') then return invalid;end if;
 if p_action in ('read_assignment','assignment') then
  if p_student is null or p_subject is null or p_month is null or p_month<>date_trunc('month',p_month)::date or p_month<date '1900-01-01' or p_month>date '9999-12-01' then return invalid;end if;
 elsif p_student is not null or p_subject is not null or p_month is not null then return invalid;end if;
 if p_action in ('read_account','read_assignment') then
  if p_login is not null or p_hash is not null or p_enabled is not null or p_expected is not null or p_request is not null then return invalid;end if;
 else
  if p_expected is null or p_expected not between -1 and 2147483646 or p_request is null or p_request !~ '^[A-Za-z0-9._-]{8,80}$' then return invalid;end if;
  if p_action in ('provision','reset') then
   if p_hash is null or p_hash !~ '^scrypt-v1:16384:8:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$' or p_enabled is not null then return invalid;end if;
   if p_action='provision' and (p_expected<>-1 or p_login is null or p_login !~ '^[a-z0-9][a-z0-9._-]{2,63}$') then return invalid;end if;
   if p_action='reset' and (p_expected<0 or p_login is not null) then return invalid;end if;
  elsif p_login is not null or p_hash is not null or p_enabled is null or (p_action='status' and p_expected<0) then return invalid;end if;
 end if;
 perform 1 from m143_teacher_admin_private.control where singleton and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','TEACHER_ADMIN_BLOCKED');end if;
 select t.staff_id,t.expires_at into actor,expiry from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp() and s.active and s.role='academic_admin'
 and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch for share of t,s;
 if actor is null then return denied;end if;
 perform 1 from m143_teacher_admin_private.teacher_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share;
 if not found then return denied;end if;
 if p_action in ('assignment','read_assignment') then
  perform 1 from m143_teacher_admin_private.subject_scopes where staff_id=actor and teacher_id=p_teacher and subject_id=p_subject and enabled for share;
  if not found then return denied;end if;
  perform 1 from public.m049_staff_student_scopes where staff_id=actor and student_id=p_student and grant_kind='manage' for share;
  if not found then return denied;end if;
 end if;
 -- Serialize absent account/assignment creation. Account before epoch follows teacher login;
 -- assignment before student gate follows teacher writer. Account updates revoke sessions via trigger.
 perform pg_advisory_xact_lock(hashtextextended('m143ta:'||p_teacher::text,0));
 select login,enabled,admin_revision into account_login,account_enabled,account_rev from m143_teacher_private.accounts where teacher_id=p_teacher for update;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then raise exception 'M143TA_EPOCH_MISSING';end if;
 if expiry<=clock_timestamp() then return denied;end if;
 if p_action='read_account' then
  return jsonb_build_object('success',true,'teacherId',p_teacher,'login',account_login,'enabled',account_enabled,'revision',coalesce(account_rev,-1));
 end if;
 if p_action='provision' then
  if account_rev is not null then return stale;end if;
  perform 1 from public.teachers where id=p_teacher and is_active for share;
  if not found then return denied;end if;
  insert into m143_teacher_private.accounts(login,teacher_id,password_hash,enabled) values(p_login,p_teacher,p_hash,false);
  old_rev:=-1;new_rev:=0;new_enabled:=false;
 elsif account_rev is null then return denied;
 elsif p_action in ('assignment','read_assignment') then
  select enabled,admin_revision into old_enabled,old_rev from m143_teacher_private.assignments where teacher_id=p_teacher and student_id=p_student and subject_id=p_subject and report_month=p_month for update;
  old_rev:=coalesce(old_rev,-1);
  perform 1 from public.m059_student_write_gates where student_id=p_student for share;
  if not found then return denied;end if;
  if expiry<=clock_timestamp() then return denied;end if;
  if p_action='read_assignment' then return jsonb_build_object('success',true,'teacherId',p_teacher,'studentId',p_student,'subjectId',p_subject,'month',to_char(p_month,'YYYY-MM'),'enabled',old_enabled,'revision',old_rev);end if;
  if old_rev<>p_expected or old_enabled is not distinct from p_enabled then return stale;end if;
  if p_enabled then
   if not account_enabled then return denied;end if;
   perform 1 from public.teachers where id=p_teacher and is_active for share;if not found then return denied;end if;
   perform 1 from public.subjects where id=p_subject and is_active for share;if not found then return denied;end if;
   perform 1 from public.students where id=p_student and is_active for share;if not found then return denied;end if;
  end if;
  if old_rev=-1 then
   if not p_enabled then return stale;end if;
   insert into m143_teacher_private.assignments(teacher_id,student_id,subject_id,report_month,enabled) values(p_teacher,p_student,p_subject,p_month,true);
  else
   update m143_teacher_private.assignments set enabled=p_enabled,admin_revision=old_rev+1 where teacher_id=p_teacher and student_id=p_student and subject_id=p_subject and report_month=p_month;
  end if;
  new_rev:=old_rev+1;new_enabled:=p_enabled;
 else
  old_rev:=account_rev;old_enabled:=account_enabled;
  if old_rev<>p_expected then return stale;end if;
  if p_action='status' then
   if old_enabled=p_enabled then return stale;end if;
   if p_enabled then perform 1 from public.teachers where id=p_teacher and is_active for share;if not found then return denied;end if;end if;
   update m143_teacher_private.accounts set enabled=p_enabled,admin_revision=old_rev+1 where teacher_id=p_teacher;
   new_enabled:=p_enabled;
  else
   -- Reset is deny-first: disable the account and revoke all old sessions. Separate enable after handoff.
   update m143_teacher_private.accounts set password_hash=p_hash,enabled=false,admin_revision=old_rev+1 where teacher_id=p_teacher;
   new_enabled:=false;
  end if;
  new_rev:=old_rev+1;
 end if;
 -- An account trigger may wait for a running teacher transaction. Roll back if the operator expired in that wait.
 if expiry<=clock_timestamp() then raise exception 'M143TA_OPERATOR_EXPIRED' using errcode='JG001';end if;
 insert into public.m143_teacher_admin_audits(request_id,actor_id,teacher_id,student_id,subject_id,report_month,action,previous_revision,new_revision,previous_enabled,new_enabled)
 values(p_request,actor,p_teacher,p_student,p_subject,p_month,p_action,old_rev,new_rev,old_enabled,new_enabled);
 return jsonb_build_object('success',true,'teacherId',p_teacher,'revision',new_rev,'enabled',new_enabled);
exception when sqlstate 'JG001' then return denied;
end;$fn$;
reset role;
revoke create on schema m143_teacher_admin_private from m143_teacher_admin_owner;
create function public.m143_teacher_admin(p_digest text,p_action text,p_teacher uuid,p_student uuid,p_subject uuid,p_month date,p_login text,p_hash text,p_enabled boolean,p_expected integer,p_request text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_teacher_admin_private.manage(p_digest,p_action,p_teacher,p_student,p_subject,p_month,p_login,p_hash,p_enabled,p_expected,p_request);
$fn$;
revoke all on function public.m143_teacher_admin(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text),m143_teacher_admin_private.manage(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.m143_teacher_admin(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text),m143_teacher_admin_private.manage(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text) to service_role;

-- M-143E2A: scoped navigation only, no enrollment or credentials.
grant select(name) on public.teachers,public.students,public.subjects to m143_teacher_admin_owner;
grant create on schema m143_teacher_admin_private to m143_teacher_admin_owner;
set local role m143_teacher_admin_owner;
create function m143_teacher_admin_private.navigation(p_digest text,p_action text,p_teacher uuid,p_cursor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid;expiry timestamptz;item record;rows jsonb:='[]'::jsonb;last_id uuid;n integer:=0;
 denied jsonb:=jsonb_build_object('success',false,'code','TEACHER_ADMIN_SCOPE_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','teachers','subjects','students')
 or ((p_action in ('subjects','students')) is distinct from (p_teacher is not null)) or (p_action='bootstrap' and p_cursor is not null)
 then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 perform 1 from m143_teacher_admin_private.control where singleton and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','TEACHER_ADMIN_BLOCKED');end if;
 select t.staff_id,t.expires_at into actor,expiry from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp() and s.active and s.role='academic_admin' and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch for share of t,s;
 if actor is null then return denied;end if;
 if p_action='bootstrap' then
  perform 1 from m143_teacher_admin_private.teacher_scopes where staff_id=actor and enabled order by teacher_id limit 1 for share;
  if not found or expiry<=clock_timestamp() then return denied;end if;
  return jsonb_build_object('success',true,'role','academic_admin');
 end if;
 if p_action='teachers' then
  for item in select t.id,t.name,t.is_active from m143_teacher_admin_private.teacher_scopes g join public.teachers t on t.id=g.teacher_id
    where g.staff_id=actor and g.enabled and (p_cursor is null or t.id>p_cursor) order by t.id limit 50 for share of g,t
  loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
 else
  perform 1 from m143_teacher_admin_private.teacher_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share;
  if not found then return denied;end if;
  if p_action='subjects' then
   for item in select s.id,s.name,s.is_active from m143_teacher_admin_private.subject_scopes g join public.subjects s on s.id=g.subject_id
     where g.staff_id=actor and g.teacher_id=p_teacher and g.enabled and (p_cursor is null or s.id>p_cursor) order by s.id limit 50 for share of g,s
   loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
  else
   for item in select s.id,s.name,s.is_active from public.m049_staff_student_scopes g join public.students s on s.id=g.student_id
     where g.staff_id=actor and g.grant_kind='manage' and (p_cursor is null or s.id>p_cursor) order by s.id limit 50 for share of g,s
   loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
  end if;
 end if;
 if expiry<=clock_timestamp() then return denied;end if;
 return jsonb_build_object('success',true,'rows',rows,'nextCursor',case when n=50 then last_id else null end);
end;$fn$;
reset role;
revoke create on schema m143_teacher_admin_private from m143_teacher_admin_owner;
create function public.m143_teacher_admin_navigation(p_digest text,p_action text,p_teacher uuid,p_cursor uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_teacher_admin_private.navigation(p_digest,p_action,p_teacher,p_cursor);
$fn$;
revoke all on function public.m143_teacher_admin_navigation(text,text,uuid,uuid),m143_teacher_admin_private.navigation(text,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m143_teacher_admin_navigation(text,text,uuid,uuid),m143_teacher_admin_private.navigation(text,text,uuid,uuid) to service_role;
