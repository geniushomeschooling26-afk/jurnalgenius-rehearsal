-- M-080: local Docker test helper for M-059 per-student gate.
-- TEST-ONLY, NEVER MIGRATE OR DEPLOY.
begin;
create function public.m080_hold_student_gate(p_student_id uuid)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $func$
begin
  perform public.m059_take_student_gate(p_student_id);
  perform pg_sleep(4);
  return jsonb_build_object('success',true,'status','gate_released');
end;
$func$;

create function public.m080_gate_holder_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp
as $func$
  select exists(
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='public.m059_student_write_gates'::regclass
      and l.mode='RowExclusiveLock' and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  );
$func$;

revoke all on function public.m080_hold_student_gate(uuid)
  from public,anon,authenticated;
revoke all on function public.m080_gate_holder_active()
  from public,anon,authenticated;
grant execute on function public.m080_hold_student_gate(uuid)
  to service_role;
grant execute on function public.m080_gate_holder_active()
  to service_role;
commit;
