-- M-142A DISPOSABLE ONLY. Never deploy to school Supabase.
-- No seed, external credential, test hold or enabled barrier.
begin;
create role m142_counselor_admin_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create table m140_counselor_private.admin_control(singleton boolean primary key check(singleton),enabled boolean not null default false);
insert into m140_counselor_private.admin_control values(true,false);
create table m140_counselor_private.admin_scopes(
 staff_id uuid not null references m042_audit_prototype.staff_identities(id),
 teacher_id uuid not null references public.teachers(id),
 enabled boolean not null default false, primary key(staff_id,teacher_id)
);
alter table m140_counselor_private.accounts add column admin_revision integer not null default 0 check(admin_revision>=0);
alter table m140_counselor_private.grants add column admin_revision integer not null default 0 check(admin_revision>=0);
create table public.m142_counselor_admin_audits(
 request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
 actor_id uuid not null references m042_audit_prototype.staff_identities(id),
 teacher_id uuid not null references public.teachers(id),
 student_id uuid references public.students(id),report_month date,
 action text not null check(action in ('provision','reset','status','grant')),
 previous_revision integer not null,new_revision integer not null,
 previous_enabled boolean,new_enabled boolean not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table m140_counselor_private.admin_control enable row level security;
alter table m140_counselor_private.admin_scopes enable row level security;
alter table public.m142_counselor_admin_audits enable row level security;
revoke all on m140_counselor_private.admin_control,m140_counselor_private.admin_scopes,public.m142_counselor_admin_audits from public,anon,authenticated,service_role;
grant usage on schema public,m042_audit_prototype,m140_counselor_private to m142_counselor_admin_owner;
grant select on public.m142_counselor_admin_audits to service_role;
grant insert(request_id,actor_id,teacher_id,student_id,report_month,action,previous_revision,new_revision,previous_enabled,new_enabled)
 on public.m142_counselor_admin_audits to m142_counselor_admin_owner;
create policy m142_audit_append on public.m142_counselor_admin_audits for insert to m142_counselor_admin_owner with check(true);
-- UPDATE privileges on authorization and master rows are lock-only.
grant select,update(enabled) on m140_counselor_private.admin_control,m140_counselor_private.admin_scopes to m142_counselor_admin_owner;
create policy m142_control_read on m140_counselor_private.admin_control for select to m142_counselor_admin_owner using(true);
create policy m142_control_lock on m140_counselor_private.admin_control for update to m142_counselor_admin_owner using(true) with check(false);
create policy m142_scope_read on m140_counselor_private.admin_scopes for select to m142_counselor_admin_owner using(true);
create policy m142_scope_lock on m140_counselor_private.admin_scopes for update to m142_counselor_admin_owner using(true) with check(false);
grant select,update(revoked_at) on public.m047_staff_sessions to m142_counselor_admin_owner;
create policy m142_staff_session_read on public.m047_staff_sessions for select to m142_counselor_admin_owner using(true);
create policy m142_staff_session_lock on public.m047_staff_sessions for update to m142_counselor_admin_owner using(true) with check(false);
grant select(id,active,role,m047_auth_epoch),update(active) on m042_audit_prototype.staff_identities to m142_counselor_admin_owner;
create policy m142_staff_read on m042_audit_prototype.staff_identities for select to m142_counselor_admin_owner using(true);
create policy m142_staff_lock on m042_audit_prototype.staff_identities for update to m142_counselor_admin_owner using(true) with check(false);
grant select,update(grant_kind) on public.m049_staff_student_scopes to m142_counselor_admin_owner;
create policy m142_student_scope_read on public.m049_staff_student_scopes for select to m142_counselor_admin_owner using(true);
create policy m142_student_scope_lock on public.m049_staff_student_scopes for update to m142_counselor_admin_owner using(true) with check(false);
grant select(id,is_active),update(is_active) on public.teachers,public.students to m142_counselor_admin_owner;
create policy m142_teacher_read on public.teachers for select to m142_counselor_admin_owner using(true);
create policy m142_teacher_lock on public.teachers for update to m142_counselor_admin_owner using(true) with check(false);
create policy m142_student_read on public.students for select to m142_counselor_admin_owner using(true);
create policy m142_student_lock on public.students for update to m142_counselor_admin_owner using(true) with check(false);
grant select(login,teacher_id,enabled,admin_revision),insert(login,teacher_id,password_hash,enabled),update(password_hash,enabled,admin_revision)
 on m140_counselor_private.accounts to m142_counselor_admin_owner;
create policy m142_account_read on m140_counselor_private.accounts for select to m142_counselor_admin_owner using(true);
create policy m142_account_create on m140_counselor_private.accounts for insert to m142_counselor_admin_owner with check(not enabled);
create policy m142_account_update on m140_counselor_private.accounts for update to m142_counselor_admin_owner using(true) with check(true);
grant select,insert(teacher_id,student_id,report_month,enabled),update(enabled,admin_revision) on m140_counselor_private.grants to m142_counselor_admin_owner;
create policy m142_grant_read on m140_counselor_private.grants for select to m142_counselor_admin_owner using(true);
create policy m142_grant_create on m140_counselor_private.grants for insert to m142_counselor_admin_owner with check(enabled);
create policy m142_grant_update on m140_counselor_private.grants for update to m142_counselor_admin_owner using(true) with check(true);
grant create on schema m140_counselor_private to m142_counselor_admin_owner;
set local role m142_counselor_admin_owner;
create function m140_counselor_private.m142_admin(
 p_digest text,p_action text,p_teacher uuid,p_student uuid,p_month date,p_login text,p_hash text,p_enabled boolean,p_expected integer,p_request text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid; account_login text; account_enabled boolean; account_rev integer;
 old_enabled boolean; old_rev integer; new_enabled boolean; new_rev integer;
 denied jsonb:=jsonb_build_object('success',false,'code','ADMIN_SCOPE_DENIED');
 invalid jsonb:=jsonb_build_object('success',false,'code','INVALID_INPUT');
 stale jsonb:=jsonb_build_object('success',false,'code','STALE_REVISION');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('provision','reset','status','grant','read_account','read_grant') or p_teacher is null then return invalid;end if;
 if p_action in ('grant','read_grant') then
  if p_student is null or p_month is null or p_month<>date_trunc('month',p_month)::date then return invalid;end if;
 elsif p_student is not null or p_month is not null then return invalid;end if;
 if p_action in ('read_account','read_grant') then
  if p_login is not null or p_hash is not null or p_enabled is not null or p_expected is not null or p_request is not null then return invalid;end if;
 else
  if p_expected is null or p_expected not between -1 and 2147483646 or p_request is null or p_request !~ '^[A-Za-z0-9._-]{8,80}$' then return invalid;end if;
  if p_action in ('provision','reset') then
   if p_hash is null or p_hash !~ '^scrypt-v1:16384:8:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$' or p_enabled is not null then return invalid;end if;
   if p_action='provision' and (p_login is null or p_login !~ '^[a-z0-9][a-z0-9._-]{2,63}$' or p_expected<>-1) then return invalid;end if;
   if p_action='reset' and p_login is not null then return invalid;end if;
  elsif p_login is not null or p_hash is not null or p_enabled is null then return invalid;end if;
 end if;
 perform 1 from m140_counselor_private.admin_control where singleton and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','ADMIN_BLOCKED');end if;
 select t.staff_id into actor from public.m047_staff_sessions t
 join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp()
 and s.active and s.role='academic_admin' and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
 for share of t,s;
 if actor is null then return denied;end if;
 perform 1 from m140_counselor_private.admin_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share;
 if not found then return denied;end if;
 if p_action in ('grant','read_grant') then
  perform 1 from public.m049_staff_student_scopes where staff_id=actor and student_id=p_student and grant_kind='manage' for share;
  if not found then return denied;end if;
 end if;
 -- Serialize absent account/grant creation for the same teacher; existing M-141
 -- account row and M-140 exact grant locks protect readers/writers and revocation.
 perform pg_advisory_xact_lock(hashtextextended('m142:'||p_teacher::text,0));
 select login,enabled,admin_revision into account_login,account_enabled,account_rev
 from m140_counselor_private.accounts where teacher_id=p_teacher for update;
 if p_action='read_account' then
  return jsonb_build_object('success',true,'teacherId',p_teacher,'login',account_login,'enabled',account_enabled,'revision',coalesce(account_rev,-1));
 end if;
 if p_action='provision' then
  if account_rev is not null then return stale;end if;
  perform 1 from public.teachers where id=p_teacher and is_active for share;
  if not found then return denied;end if;
  insert into m140_counselor_private.accounts(login,teacher_id,password_hash,enabled) values(p_login,p_teacher,p_hash,false);
  old_rev:=-1;new_rev:=0;new_enabled:=false;
 elsif account_rev is null then return denied;
 elsif p_action in ('grant','read_grant') then
  select enabled,admin_revision into old_enabled,old_rev from m140_counselor_private.grants
   where teacher_id=p_teacher and student_id=p_student and report_month=p_month for update;
  old_rev:=coalesce(old_rev,-1);
  if p_action='read_grant' then return jsonb_build_object('success',true,'teacherId',p_teacher,'studentId',p_student,'month',to_char(p_month,'YYYY-MM'),'enabled',old_enabled,'revision',old_rev);end if;
  if old_rev<>p_expected or old_enabled is not distinct from p_enabled then return stale;end if;
  if p_enabled then
   if not account_enabled then return denied;end if;
   perform 1 from public.teachers where id=p_teacher and is_active for share;
   if not found then return denied;end if;
   perform 1 from public.students where id=p_student and is_active for share;
   if not found then return denied;end if;
  end if;
  if old_rev=-1 then
   if not p_enabled then return stale;end if;
   insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled) values(p_teacher,p_student,p_month,true);
  else
   update m140_counselor_private.grants set enabled=p_enabled,admin_revision=old_rev+1
    where teacher_id=p_teacher and student_id=p_student and report_month=p_month;
  end if;
  new_enabled:=p_enabled;new_rev:=old_rev+1;
 else
  old_rev:=account_rev;old_enabled:=account_enabled;
  if old_rev<>p_expected then return stale;end if;
  if p_action='status' then
   if old_enabled=p_enabled then return stale;end if;
   if p_enabled then
    perform 1 from public.teachers where id=p_teacher and is_active for share;
    if not found then return denied;end if;
   end if;
   update m140_counselor_private.accounts set enabled=p_enabled,admin_revision=old_rev+1 where teacher_id=p_teacher;
   new_enabled:=p_enabled;
  else
   update m140_counselor_private.accounts set password_hash=p_hash,admin_revision=old_rev+1 where teacher_id=p_teacher;
   new_enabled:=old_enabled;
  end if;
  -- M-141 account trigger revokes all existing sessions in this transaction.
  new_rev:=old_rev+1;
 end if;
 insert into public.m142_counselor_admin_audits(request_id,actor_id,teacher_id,student_id,report_month,action,previous_revision,new_revision,previous_enabled,new_enabled)
 values(p_request,actor,p_teacher,p_student,p_month,p_action,old_rev,new_rev,old_enabled,new_enabled);
 return jsonb_build_object('success',true,'teacherId',p_teacher,'revision',new_rev,'enabled',new_enabled);
end;$fn$;
reset role;
revoke create on schema m140_counselor_private from m142_counselor_admin_owner;
create function public.m142_admin(p_digest text,p_action text,p_teacher uuid,p_student uuid,p_month date,p_login text,p_hash text,p_enabled boolean,p_expected integer,p_request text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m140_counselor_private.m142_admin(p_digest,p_action,p_teacher,p_student,p_month,p_login,p_hash,p_enabled,p_expected,p_request);
$fn$;
revoke all on function public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text),m140_counselor_private.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text),m140_counselor_private.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text) to service_role;
do $check$
begin
 if has_column_privilege('m142_counselor_admin_owner','m140_counselor_private.accounts','password_hash','SELECT')
 or has_any_column_privilege('m142_counselor_admin_owner','public.counselor_reports','UPDATE')
 or has_any_column_privilege('service_role','m140_counselor_private.accounts','UPDATE')
 or has_any_column_privilege('service_role','m140_counselor_private.grants','UPDATE')
 or has_function_privilege('anon','public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text)','EXECUTE')
 or has_function_privilege('authenticated','public.m142_admin(text,text,uuid,uuid,date,text,text,boolean,integer,text)','EXECUTE')
 then raise exception 'M142_PRIVILEGE_DRIFT';end if;
end;$check$;
commit;
notify pgrst,'reload schema';
