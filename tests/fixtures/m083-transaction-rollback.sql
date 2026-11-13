-- M-083: CI-ONLY PostgreSQL rollback and audit-atomicity experiment.
-- This is not a school migration and must never be deployed.
begin;
create table public.m083_test_audit(
  student_id uuid not null references public.students(id),
  event_tag text not null,
  new_name text not null,
  primary key(student_id,event_tag)
);
alter table public.m083_test_audit enable row level security;
revoke all on public.m083_test_audit from public,anon,authenticated;
grant select,insert on public.m083_test_audit to service_role;

create function public.m083_student_change_with_audit(
  p_student_id uuid,p_new_name text,p_abort boolean
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $func$
declare
  v_epoch bigint;
  v_student uuid;
  v_revision bigint;
begin
  if p_student_id is null or p_abort is null
    or p_new_name is null or p_new_name !~ '^M083_[A-Z_]+$'
  then raise exception 'M083_INVALID_INPUT' using errcode='23514';
  end if;

  select revision into strict v_epoch
    from public.m082_master_epoch where id=1 for share;
  perform public.m059_take_student_gate(p_student_id);

  update public.students set name=p_new_name
    where id=p_student_id returning id into v_student;
  if v_student is null then
    raise exception 'M083_STUDENT_MISSING' using errcode='23514';
  end if;
  update public.m059_student_write_gates
    set revision=revision+1 where student_id=p_student_id
    returning revision into strict v_revision;
  insert into public.m083_test_audit(student_id,event_tag,new_name)
    values (p_student_id,'M083_TEST_WRITE',p_new_name);

  if p_abort then
    raise exception 'M083_INJECTED_FAILURE' using errcode='P0001';
  end if;
  return jsonb_build_object('success',true,'studentId',p_student_id,
    'revision',v_revision,'epoch',v_epoch);
end;
$func$;

revoke all on function public.m083_student_change_with_audit(uuid,text,boolean)
  from public,anon,authenticated;
grant execute on function public.m083_student_change_with_audit(uuid,text,boolean)
  to service_role;
commit;
