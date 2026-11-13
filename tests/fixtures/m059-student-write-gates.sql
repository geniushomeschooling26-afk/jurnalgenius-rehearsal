-- M-059: CI-only PER-STUDENT gate prototype, NOT a migration.
-- Safe only for writers that cooperate by taking this gate first.
-- Existing active routes DO NOT cooperate. DO NOT DEPLOY to school DB.
begin;
create table public.m059_student_write_gates(
  student_id uuid primary key references public.students(id) on delete restrict,
  revision bigint not null default 0 check(revision>=0),
  updated_at timestamptz not null default now()
);
alter table public.m059_student_write_gates enable row level security;
revoke all on public.m059_student_write_gates from public,anon,authenticated;
grant select,insert,update(revision,updated_at)
  on public.m059_student_write_gates to service_role;

create function public.m059_take_student_gate(p_student_id uuid)
returns bigint language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare v_rev bigint;
begin
  if p_student_id is null then
    raise exception 'M059_INVALID_STUDENT' using errcode='23514';
  end if;
  insert into public.m059_student_write_gates(student_id)
    select id from public.students where id=p_student_id
    on conflict(student_id) do nothing;
  select revision into v_rev
    from public.m059_student_write_gates
    where student_id=p_student_id for update;
  if not found then
    raise exception 'M059_STUDENT_MISSING' using errcode='23514';
  end if;
  return v_rev;
end;
$$;
revoke all on function public.m059_take_student_gate(uuid)
  from public,anon,authenticated;
grant execute on function public.m059_take_student_gate(uuid)
  to service_role;

-- Fixture writer accepts explicit scope and operates on student identity
-- or per-student monthly sikap. Both changes are non-sensitive fake data.
create function public.m059_cooperative_write(
  p_student_id uuid,p_kind text,p_month date,p_value text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $$
declare v_id uuid;
begin
  if p_kind not in ('student','attitudes')
    or p_value is null or length(p_value)>120 then
    raise exception 'M059_INVALID_WRITE' using errcode='23514';
  end if;
  perform public.m059_take_student_gate(p_student_id);
  if p_kind='student' then
    update public.students set name=p_value,updated_at=clock_timestamp()
      where id=p_student_id returning id into v_id;
  elsif p_kind='attitudes' then
    if p_value not in ('A','B','C','D') then
      raise exception 'M059_INVALID_GRADE' using errcode='23514';end if;
    update public.student_monthly_attitudes
      set kerajinan=p_value,version=version+1,updated_at=clock_timestamp()
      where student_id=p_student_id and report_month=p_month
      returning student_id into v_id;
  end if;
  if v_id IS DISTINCT FROM p_student_id then
    raise exception 'M059_MISSING_TARGET' using errcode='23514';
  end if;
  update public.m059_student_write_gates
    set revision=revision+1,updated_at=clock_timestamp()
    where student_id=p_student_id;
  return jsonb_build_object('success',true,'studentId',p_student_id,'kind',p_kind);
end;
$$;
revoke all on function public.m059_cooperative_write(uuid,text,date,text)
  from public,anon,authenticated;
grant execute on function public.m059_cooperative_write(uuid,text,date,text)
  to service_role;
commit;
