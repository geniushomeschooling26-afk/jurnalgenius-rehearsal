-- M-136 DISPOSABLE DOCKER ONLY. NEVER DEPLOY to school Supabase.
-- Independent database maintenance barrier rehearsal; no migration approval.
-- Closed by default. One private control row, no broad source-table lock at runtime.
begin;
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
  -- Shared lock lasts until source transaction commits or rolls back.
  -- A closing operator UPDATE waits for admitted source transactions.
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
-- DDL is only installed in disposable DB. Ordinary runtime takes a row lock,
-- not a broad SHARE lock on students. ALWAYS also covers replication-role DML.
create trigger m136_student_write_barrier
before insert or update or delete or truncate on public.students
for each statement execute function m136_maintenance_private.enforce_student_write_barrier();
alter table public.students enable always trigger m136_student_write_barrier;
do $check$
begin
  if has_schema_privilege('service_role','m136_maintenance_private','USAGE')
    or has_table_privilege('service_role','m136_maintenance_private.student_write_control','UPDATE')
    or has_table_privilege('m124_student_owner','m136_maintenance_private.student_write_control','UPDATE')
    or has_table_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
    or exists(select 1 from pg_roles where rolname='m136_maintenance_owner'
      and (rolcanlogin or rolsuper or rolbypassrls))
    or not exists(select 1 from pg_trigger where tgrelid='public.students'::regclass
      and tgname='m136_student_write_barrier' and tgenabled='A')
  then raise exception 'M136_PRIVILEGE_BOUNDARY_BROKEN' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
