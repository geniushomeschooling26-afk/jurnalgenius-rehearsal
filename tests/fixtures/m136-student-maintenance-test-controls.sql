-- M-136 test-only controls. NEVER deploy; intentionally separate from candidate.
-- These synthetic service_role controls are forbidden in any hosted migration.
begin;
create function public.m136_test_set_barrier(p_open boolean)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
begin
  if p_open is null then raise exception 'M136_INVALID_TEST_VALUE';end if;
  update m136_maintenance_private.student_write_control set writes_open=p_open
    where singleton=true;
  if not found then raise exception 'M136_TEST_GATE_MISSING';end if;
  return p_open;
end;
$fn$;
create function public.m136_test_gate_lock_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
 select exists(select 1 from pg_catalog.pg_locks l join pg_catalog.pg_class c on c.oid=l.relation
   join pg_catalog.pg_namespace n on n.oid=c.relnamespace
   where n.nspname='m136_maintenance_private' and c.relname='student_write_control'
     and pid<>pg_catalog.pg_backend_pid() and mode='RowShareLock' and granted);
$fn$;
-- Fixed student A; invoke actual writer then keep transaction open for race.
create function public.m136_test_hold_status(p_session_digest text,p_revision bigint,p_active boolean)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare v jsonb;
begin
  v:=public.m126_guarded_student_mutate(p_session_digest,
    '20000000-0000-4000-8000-000000000071'::uuid,'status',
    null,null,null,null,null,p_active,p_revision,'m136-race-status',0);
  if v->>'success'='true' then perform pg_catalog.pg_sleep(2.5);end if;
  return v;
end;
$fn$;
revoke all on function public.m136_test_set_barrier(boolean),public.m136_test_gate_lock_active(),
  public.m136_test_hold_status(text,bigint,boolean) from public,anon,authenticated;
grant execute on function public.m136_test_set_barrier(boolean),public.m136_test_gate_lock_active(),
  public.m136_test_hold_status(text,bigint,boolean) to service_role;
commit;
notify pgrst,'reload schema';
