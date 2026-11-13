-- M-141 CI-ONLY disposable candidate. NEVER deploy to school Supabase.
-- Requires M-140. No credentials, grants or enabled feature flags are seeded here.
begin;
create role m141_session_owner nologin nosuperuser nocreatedb nocreaterole nobypassrls noinherit;
create table m140_counselor_private.accounts(
 login text primary key check(login ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
 teacher_id uuid not null unique references public.teachers(id),
 password_hash text not null check(length(password_hash) between 100 and 200),
 enabled boolean not null default false
);
alter table m140_counselor_private.accounts enable row level security;
revoke all on m140_counselor_private.accounts from public,anon,authenticated,service_role;
grant usage on schema public,m140_counselor_private to m141_session_owner;
grant select on m140_counselor_private.accounts to m141_session_owner;
grant update(enabled) on m140_counselor_private.accounts to m141_session_owner;
create policy m141_account_read on m140_counselor_private.accounts for select to m141_session_owner using(true);
create policy m141_account_lock on m140_counselor_private.accounts for update to m141_session_owner using(true) with check(false);
grant select,insert,update(revoked_at) on m140_counselor_private.sessions to m141_session_owner;
create policy m141_sessions_read on m140_counselor_private.sessions for select to m141_session_owner using(true);
create policy m141_sessions_insert on m140_counselor_private.sessions for insert to m141_session_owner with check(revoked_at is null and expires_at<=clock_timestamp()+interval '4 hours');
create policy m141_sessions_revoke on m140_counselor_private.sessions for update to m141_session_owner using(true) with check(revoked_at is not null);
grant select,update(is_active) on public.teachers to m141_session_owner;
create policy m141_teachers_read on public.teachers for select to m141_session_owner using(true);
create policy m141_teachers_lock on public.teachers for update to m141_session_owner using(true) with check(false);
grant select,update(revision) on public.m082_master_epoch to m141_session_owner;
create policy m141_epoch_read on public.m082_master_epoch for select to m141_session_owner using(true);
create policy m141_epoch_lock on public.m082_master_epoch for update to m141_session_owner using(true) with check(false);
-- Account mutation revokes sessions atomically. Writers hold SHARE on the session,
-- so disable/reset waits for admitted writes, and subsequent writes are denied.
grant create on schema m140_counselor_private to m141_session_owner;
set local role m141_session_owner;
create function m140_counselor_private.account_revocation()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
begin
 update m140_counselor_private.sessions set revoked_at=clock_timestamp()
 where teacher_id=old.teacher_id and revoked_at is null;
 if tg_op='DELETE' then return old;end if;
 return new;
end;
$fn$;
create function m140_counselor_private.m141_session(p_action text,p_login text,p_hash text,p_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare a m140_counselor_private.accounts%rowtype;e bigint;expiry timestamptz;
begin
 if p_action='revoke' then
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return null;end if;
  update m140_counselor_private.sessions set revoked_at=coalesce(revoked_at,clock_timestamp()) where digest=p_digest;
  return jsonb_build_object('revoked',true);
 end if;
 if p_action is null or p_action not in ('lookup','issue') or p_login is null or p_login !~ '^[a-z0-9][a-z0-9._-]{2,63}$' then return null;end if;
 select * into a from m140_counselor_private.accounts where login=p_login and enabled for share;
 if not found then return null;end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 select m140_counselor_epoch into e from public.teachers where id=a.teacher_id and is_active for share;
 if not found then return null;end if;
 if p_action='lookup' then return jsonb_build_object('passwordHash',a.password_hash);end if;
 if p_hash is distinct from a.password_hash or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return null;end if;
 expiry:=clock_timestamp()+interval '4 hours';
 insert into m140_counselor_private.sessions(digest,teacher_id,auth_epoch,expires_at) values(p_digest,a.teacher_id,e,expiry);
 return jsonb_build_object('issued',true,'expiresAt',expiry);
end;
$fn$;
reset role;
revoke create on schema m140_counselor_private from m141_session_owner;
create trigger m141_account_revoke after update or delete on m140_counselor_private.accounts for each row execute function m140_counselor_private.account_revocation();
revoke all on function m140_counselor_private.account_revocation() from public,anon,authenticated,service_role;
-- Scoped read uses the same restricted source reader and lock order as M-140.
grant create on schema m140_counselor_private to m140_counselor_owner;
set local role m140_counselor_owner;
create function m140_counselor_private.m141_read(p_digest text,p_action text,p_month date,p_student uuid,p_cursor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare s m140_counselor_private.sessions%rowtype;g record;r public.counselor_reports%rowtype;
 rows jsonb:='[]'::jsonb;student_name text;last_id uuid;count_rows integer:=0;locked_students uuid[];
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','list','detail') then return null;end if;
 select * into s from m140_counselor_private.sessions where digest=p_digest and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then return null;end if;
 if p_action<>'bootstrap' then
  if p_month is null or p_month<>date_trunc('month',p_month)::date or (p_action='detail' and p_student is null) then return null;end if;
  -- Lock exact grants before master epoch/gates, in deterministic student order.
  select array_agg(locked.student_id order by locked.student_id) into locked_students from (
   select student_id from m140_counselor_private.grants where teacher_id=s.teacher_id and report_month=p_month and enabled
   and (p_action<>'detail' or student_id=p_student) and (p_cursor is null or student_id>p_cursor)
   order by student_id limit 50 for share) locked;
 end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 -- Bootstrap has no data scope and never grants access to students or reports.
 if p_action='bootstrap' then
  perform 1 from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch for share;
  if not found or s.expires_at<=clock_timestamp() then return null;end if;
  return jsonb_build_object('authenticated',true);
 end if;
 for g in select unnest(locked_students) as student_id
 loop
  last_id:=g.student_id;count_rows:=count_rows+1;
  perform 1 from public.m059_student_write_gates where student_id=g.student_id for share;
  if not found then continue;end if;
  perform 1 from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch for share;
  if not found then return null;end if;
  select name into student_name from public.students where id=g.student_id and is_active for share;
  if not found then continue;end if;
  select * into r from public.counselor_reports where student_id=g.student_id and report_month=p_month and counselor_teacher_id=s.teacher_id;
  rows:=rows||jsonb_build_array(jsonb_build_object('studentId',g.student_id,'name',student_name,'month',to_char(p_month,'YYYY-MM'),'report',
   case when r.id is null then null else jsonb_build_object('id',r.id,'studentId',r.student_id,'month',to_char(r.report_month,'YYYY-MM'),
   'status',r.status,'version',r.version,'behaviorDescription',r.behavior_description,'followUpPlan',r.follow_up_plan,'revisionNote',r.revision_note,'updatedAt',r.updated_at) end));
 end loop;
 -- Deny expired sessions even if expiry elapsed during a lock wait.
 if s.expires_at<=clock_timestamp() then return null;end if;
 perform 1 from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch for share;
 if not found then return null;end if;
 if p_action='detail' and jsonb_array_length(rows)<>1 then return null;end if;
 return jsonb_build_object('rows',rows,'nextCursor',case when count_rows=50 then last_id else null end);
end;
$fn$;
reset role;
revoke create on schema m140_counselor_private from m140_counselor_owner;
create function public.m141_session(p_action text,p_login text,p_hash text,p_digest text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m140_counselor_private.m141_session(p_action,p_login,p_hash,p_digest); $fn$;
create function public.m141_read(p_digest text,p_action text,p_month date,p_student uuid,p_cursor uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m140_counselor_private.m141_read(p_digest,p_action,p_month,p_student,p_cursor); $fn$;
revoke all on function public.m141_session(text,text,text,text),m140_counselor_private.m141_session(text,text,text,text),public.m141_read(text,text,date,uuid,uuid),m140_counselor_private.m141_read(text,text,date,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m141_session(text,text,text,text),m140_counselor_private.m141_session(text,text,text,text),public.m141_read(text,text,date,uuid,uuid),m140_counselor_private.m141_read(text,text,date,uuid,uuid) to service_role;
do $check$
declare r text;f text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_any_column_privilege(r,'m140_counselor_private.accounts','SELECT') or has_any_column_privilege(r,'m140_counselor_private.accounts','INSERT') or has_any_column_privilege(r,'m140_counselor_private.accounts','UPDATE')
   or has_table_privilege(r,'m140_counselor_private.accounts','DELETE') or has_table_privilege(r,'m140_counselor_private.accounts','TRUNCATE')
   or has_any_column_privilege(r,'m140_counselor_private.sessions','INSERT') or has_any_column_privilege(r,'m140_counselor_private.sessions','UPDATE')
   or pg_has_role(r,'m141_session_owner','MEMBER') then raise exception 'M141_RAW_PRIVILEGE';end if;
 end loop;
 if not exists(select 1 from pg_roles where rolname='m141_session_owner' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit)
  or has_schema_privilege('m141_session_owner','m140_counselor_private','CREATE')
  or has_any_column_privilege('m141_session_owner','public.counselor_reports','INSERT') then raise exception 'M141_OWNER_BOUNDARY';end if;
 foreach f in array array['public.m141_session(text,text,text,text)','public.m141_read(text,text,date,uuid,uuid)'] loop
  if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') then raise exception 'M141_BROWSER_EXECUTE';end if;
 end loop;
end;
$check$;
commit;
notify pgrst,'reload schema';
