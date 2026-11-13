-- M-079 LOCAL TEST FIXTURE ONLY. Never migrate to a school database.
-- Holds one synthetic journal insert open to test PostgREST archive isolation.
begin;
create function public.m079_insert_phantom_and_hold(
  p_journal_id uuid, p_student_id uuid
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp
as $func$
begin
  insert into public.journal_students(journal_id,student_id,attendance)
  values(p_journal_id,p_student_id,'Izin');
  perform pg_sleep(4);
  return jsonb_build_object('success',true,'status','writer_committed');
end;
$func$;

create function public.m079_writer_lock_active()
returns boolean
language sql security invoker set search_path=pg_catalog,pg_temp
as $func$
  select exists(
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='public.journal_students'::regclass
      and l.mode='RowExclusiveLock'
      and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  );
$func$;

revoke all on function public.m079_insert_phantom_and_hold(uuid,uuid)
  from public,anon,authenticated;
revoke all on function public.m079_writer_lock_active()
  from public,anon,authenticated;
grant execute on function public.m079_insert_phantom_and_hold(uuid,uuid)
  to service_role;
grant execute on function public.m079_writer_lock_active()
  to service_role;
commit;
