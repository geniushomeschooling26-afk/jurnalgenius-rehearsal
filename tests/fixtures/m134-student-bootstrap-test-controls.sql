-- M-134 DISPOSABLE TEST CONTROLS ONLY. NEVER DEPLOY.
-- Separate from the candidate RPC. Install after M-130, before M-122.
-- Fixed CI identities/sessions, no user-selected actor or arbitrary digest.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active)
values
 ('47000000-0000-4000-8000-000000000134','idp:m134-student-only','academic_admin',true),
 ('47000000-0000-4000-8000-000000000135','idp:m134-no-grants','academic_admin',true),
 ('47000000-0000-4000-8000-000000000136','idp:m134-auditor','academic_auditor',true),
 ('47000000-0000-4000-8000-000000000137','idp:m134-inactive','academic_admin',false);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind)
values ('47000000-0000-4000-8000-000000000134','20000000-0000-4000-8000-000000000071','manage');
insert into public.m124_student_create_grants(staff_id,category,grant_kind)
values ('47000000-0000-4000-8000-000000000134','Independent','manage');
-- No global teacher or subject grants for ANY new staff identity.
-- Digests match Buffer.alloc(32,n) with the normal cookie digest domain.
insert into public.m047_staff_sessions(session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at,revoked_at)
select v.d,s.id,s.role,s.m047_auth_epoch,
  case when v.expired then now()-interval '2 hours' else now() end,
  case when v.expired then now()-interval '1 hour' else now()+interval '1 hour' end,
  case when v.revoked then now() else null end
from (values
 ('fb539317808c0f1dccb9f2711ea0d9e31aa82c92ed84a882b984db52c08e78c1','47000000-0000-4000-8000-000000000134',false,false),
 ('439f436af28a942913cfde54ea722ea0b1f968fdbc7ce83d0a98f61ff8a5f875','47000000-0000-4000-8000-000000000135',false,false),
 ('eb36b39b48cf9d4b5065ddc886613062c1772fd16ab8bfb4483f63532a92f2e9','47000000-0000-4000-8000-000000000136',false,false),
 ('4a218fdbbb213c328438a1b559491aed8c856dd2c435bee58eb993c65aec2958','47000000-0000-4000-8000-000000000137',false,false),
 ('3198706e2274e0d118e78a6fc1bbca9644f92b8f9bb85a25ed53a3aa3e5fc7fd','47000000-0000-4000-8000-000000000134',true,false),
 ('3d96982a1e3120a314bcbec5d93eec25d27ca2bd7796ab04550a30d7b376c86c','47000000-0000-4000-8000-000000000134',false,false),
 ('b2fcbf80024ccca119eaefc1f97a5e62dc139b6ef6c398cd7d1c4ddf19f1807a','47000000-0000-4000-8000-000000000134',false,true),
 ('9ae7e0a947b4f07c079e8bdaafbfa3f52ed3085f65e9397224f5c36152e2396f','47000000-0000-4000-8000-000000000134',false,false)
) as v(d,staff,expired,revoked)
join m042_audit_prototype.staff_identities s on s.id=v.staff::uuid;

-- Same transaction invokes the REAL candidate and retains its actual locks.
-- Test-only fixed n=141 (revoke) or n=134 (role) session; never arbitrary input.
create function public.m134_test_hold_identity(p_case text)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare v_result jsonb;v_digest text;
begin
  if p_case='revoke' then v_digest:='9ae7e0a947b4f07c079e8bdaafbfa3f52ed3085f65e9397224f5c36152e2396f';
  elsif p_case='role' then v_digest:='fb539317808c0f1dccb9f2711ea0d9e31aa82c92ed84a882b984db52c08e78c1';
  else raise exception 'M134_INVALID_TEST_CASE' using errcode='23514';end if;
  v_result:=public.m134_student_bootstrap_for_staff(v_digest);
  if v_result is not null then perform pg_catalog.pg_sleep(2.5);end if;
  return v_result;
end;
$fn$;
create function public.m134_test_identity_lock_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select exists(select 1 from pg_catalog.pg_locks a join pg_catalog.pg_locks b on a.pid=b.pid
    where a.pid<>pg_catalog.pg_backend_pid() and a.granted and b.granted
      and a.mode='RowShareLock' and b.mode='RowShareLock'
      and a.relation='public.m047_staff_sessions'::regclass
      and b.relation='m042_audit_prototype.staff_identities'::regclass);
$fn$;
create function public.m134_test_revoke_session()
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
begin
  update public.m047_staff_sessions set revoked_at=clock_timestamp()
   where session_digest='9ae7e0a947b4f07c079e8bdaafbfa3f52ed3085f65e9397224f5c36152e2396f'
     and revoked_at is null;
  return found;
end;
$fn$;
create function public.m134_test_set_role(p_role text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
begin
  if p_role not in ('academic_admin','academic_auditor') or p_role is null then
    raise exception 'M134_INVALID_TEST_ROLE' using errcode='23514';end if;
  update m042_audit_prototype.staff_identities set role=p_role
   where id='47000000-0000-4000-8000-000000000134' and role<>p_role;
  return found;
end;
$fn$;
create function public.m134_test_remove_category()
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
begin
  delete from public.m124_student_create_grants
    where staff_id='47000000-0000-4000-8000-000000000134' and category='Independent';
  return found;
end;
$fn$;
revoke all on function public.m134_test_hold_identity(text),public.m134_test_identity_lock_active(),
  public.m134_test_revoke_session(),public.m134_test_set_role(text),public.m134_test_remove_category()
  from public,anon,authenticated;
grant execute on function public.m134_test_hold_identity(text),public.m134_test_identity_lock_active(),
  public.m134_test_revoke_session(),public.m134_test_set_role(text),public.m134_test_remove_category()
  to service_role;
do $check$
begin
  if exists(select 1 from public.m107_master_global_grants where staff_id in (
    '47000000-0000-4000-8000-000000000134','47000000-0000-4000-8000-000000000135'))
    or has_function_privilege('anon','public.m134_test_set_role(text)','EXECUTE')
    or has_function_privilege('authenticated','public.m134_test_revoke_session()','EXECUTE')
  then raise exception 'M134_INVALID_TEST_ISOLATION' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
