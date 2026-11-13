-- M-082: CI-ONLY scoped transaction-lock experiment. NEVER deploy/migrate.
-- No LOCK TABLE, no global SHARE TABLE locks, no archive-writing endpoint.
-- Reader: master epoch FOR SHARE -> per-student M-059 gate; both held to commit.
-- Cooperative master writer: UPDATE epoch row before modifying teacher name.
-- Cooperative student writer: master epoch FOR SHARE -> student gate -> write.
begin;

create table public.m082_master_epoch (
  id smallint primary key check(id=1),
  revision bigint not null default 0 check(revision>=0)
);
insert into public.m082_master_epoch(id,revision) values(1,0);
alter table public.m082_master_epoch enable row level security;
revoke all on public.m082_master_epoch from public,anon,authenticated;
grant select,update on public.m082_master_epoch to service_role;

create function public.m082_read_hold(
  p_student_id uuid, p_teacher_id uuid, p_hold_seconds integer
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $func$
declare
  v_epoch bigint;
  v_student text;
  v_teacher text;
begin
  if p_hold_seconds is null or p_hold_seconds not between 1 and 5
    then raise exception 'M082_INVALID_HOLD_SECONDS' using errcode='23514';
  end if;
  select revision into strict v_epoch from public.m082_master_epoch
  where id=1 for share;
  perform public.m059_take_student_gate(p_student_id);
  select name into strict v_student from public.students where id=p_student_id;
  select name into strict v_teacher from public.teachers where id=p_teacher_id;
  perform pg_catalog.pg_sleep(p_hold_seconds::double precision);
  return jsonb_build_object('success',true,'epoch',v_epoch,
    'studentName',v_student,'teacherName',v_teacher);
end;
$func$;

create function public.m082_rename_student(
  p_student_id uuid, p_new_name text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $func$
declare
  v_epoch bigint;
  v_student uuid;
begin
  if p_new_name is null or p_new_name !~ '^M082_[A-Z_]+$'
    then raise exception 'M082_INVALID_STUDENT_NAME' using errcode='23514';
  end if;
  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;
  perform public.m059_take_student_gate(p_student_id);
  update public.students set name=p_new_name
    where id=p_student_id returning id into v_student;
  if v_student is null then
    raise exception 'M082_STUDENT_NOT_FOUND' using errcode='23514';
  end if;
  update public.m059_student_write_gates
    set revision=revision+1 where student_id=p_student_id;
  return jsonb_build_object('success',true,'epoch',v_epoch);
end;
$func$;

create function public.m082_rename_teacher(
  p_teacher_id uuid, p_new_name text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $func$
declare
  v_epoch bigint;
  v_teacher uuid;
begin
  if p_new_name is null or p_new_name !~ '^M082_[A-Z_]+$'
    then raise exception 'M082_INVALID_TEACHER_NAME' using errcode='23514';
  end if;
  -- Row UPDATE blocks until every cooperating archive reader commits.
  update public.m082_master_epoch set revision=revision+1
    where id=1 returning revision into strict v_epoch;
  update public.teachers set name=p_new_name
    where id=p_teacher_id returning id into v_teacher;
  if v_teacher is null then
    raise exception 'M082_TEACHER_NOT_FOUND' using errcode='23514';
  end if;
  return jsonb_build_object('success',true,'epoch',v_epoch);
end;
$func$;

-- Observability of the test-only read transaction; table-level RowShareLock
-- is an AUTOMATIC PostgreSQL lock acquired by SELECT ... FOR SHARE.
-- It is NOT a manual LOCK TABLE SHARE on school source tables.
create function public.m082_epoch_reader_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $func$
  select exists (
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='public.m082_master_epoch'::regclass
      and l.mode='RowShareLock' and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  );
$func$;

revoke all on function public.m082_read_hold(uuid,uuid,integer)
  from public,anon,authenticated;
revoke all on function public.m082_rename_student(uuid,text)
  from public,anon,authenticated;
revoke all on function public.m082_rename_teacher(uuid,text)
  from public,anon,authenticated;
revoke all on function public.m082_epoch_reader_active()
  from public,anon,authenticated;
grant execute on function public.m082_read_hold(uuid,uuid,integer)
  to service_role;
grant execute on function public.m082_rename_student(uuid,text)
  to service_role;
grant execute on function public.m082_rename_teacher(uuid,text)
  to service_role;
grant execute on function public.m082_epoch_reader_active()
  to service_role;
commit;
