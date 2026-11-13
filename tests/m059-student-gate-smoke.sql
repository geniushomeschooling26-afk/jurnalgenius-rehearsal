-- M-059 disposable PostgreSQL smoke; all mutations rolled back.
begin;
do $check$
begin
  if not (select relrowsecurity
      from pg_class where oid='public.m059_student_write_gates'::regclass)
    or has_table_privilege('anon','public.m059_student_write_gates','SELECT')
    or has_table_privilege('authenticated','public.m059_student_write_gates','INSERT')
    or has_table_privilege('service_role','public.m059_student_write_gates','DELETE')
    or has_function_privilege('anon','public.m059_take_student_gate(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.m059_cooperative_write(uuid,text,date,text)','EXECUTE')
    or not has_function_privilege('service_role','public.m059_take_student_gate(uuid)','EXECUTE')
    or not has_function_privilege('service_role','public.m059_cooperative_write(uuid,text,date,text)','EXECUTE')
  then raise exception 'M059_ROLE_PERMISSIONS_FAILED';end if;
end;
$check$;
set local role service_role;
do $check$
declare
  a uuid:='20000000-0000-4000-8000-000000000071';
  b uuid:='20000000-0000-4000-8000-000000000072';
  outcome jsonb;
begin
  if public.m059_take_student_gate(a)<>0
    or public.m059_take_student_gate(b)<>0
  then raise exception 'M059_GATES_NOT_INITIALIZED';end if;
  outcome:=public.m059_cooperative_write(a,'student',null,
    'M059_SISWA_A_FIKTIF');
  if outcome->>'success'<>'true'
    or (select name from public.students where id=a)<>'M059_SISWA_A_FIKTIF'
    or (select revision from public.m059_student_write_gates
       where student_id=a)<>1
    or (select revision from public.m059_student_write_gates
       where student_id=b)<>0
  then raise exception 'M059_STUDENT_SCOPE_NOT_ISOLATED';end if;
  outcome:=public.m059_cooperative_write(b,'student',null,
    'M059_SISWA_B_FIKTIF');
  if outcome->>'success'<>'true'
    or (select revision from public.m059_student_write_gates where student_id=b)<>1
    or (select revision from public.m059_student_write_gates where student_id=a)<>1
  then raise exception 'M059_DIFFERENT_STUDENT_GATE_COLLISION';end if;
end;
$check$;
reset role;
rollback;
