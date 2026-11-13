-- M-094 CI ONLY: role-change race and monotonic auth_epoch invalidation.
-- Disposable Docker after M-093 ONLY. Never deploy to school Supabase.
begin;
-- M-093 deleted this manage grant; restore exclusively for NEW M-094 test.
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind)
values('47000000-0000-4000-8000-000000000001',
       '20000000-0000-4000-8000-000000000071','manage');
-- Use a new fake session. Old M-093 session C is revoked; D is old.
select public.m047_issue_staff_session(repeat('e',64),
  '47000000-0000-4000-8000-000000000001'::uuid);

create function public.m094_set_test_staff_role(p_role text)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_epoch bigint;
begin
  if p_role is null or p_role not in ('academic_admin','academic_auditor') then
    return jsonb_build_object('success',false,'code','INVALID_ROLE');
  end if;
  update m042_audit_prototype.staff_identities s
  set role=p_role
  where s.id='47000000-0000-4000-8000-000000000001'::uuid
  returning s.m047_auth_epoch into v_epoch;
  if not found then raise exception 'M094_ADMIN_MISSING' using errcode='23514';end if;
  return jsonb_build_object('success',true,'role',p_role,'epoch',v_epoch);
end;
$fn$;

create function public.m094_test_admin_epoch()
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select jsonb_build_object('role',s.role,'epoch',s.m047_auth_epoch)
  from m042_audit_prototype.staff_identities s
  where s.id='47000000-0000-4000-8000-000000000001'::uuid;
$fn$;
revoke all on function public.m094_set_test_staff_role(text)
  from public,anon,authenticated;
revoke all on function public.m094_test_admin_epoch()
  from public,anon,authenticated;
grant execute on function public.m094_set_test_staff_role(text)
  to service_role;
grant execute on function public.m094_test_admin_epoch()
  to service_role;
commit;
notify pgrst, 'reload schema';
