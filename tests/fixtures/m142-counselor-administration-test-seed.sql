-- M-142 SYNTHETIC ONLY. Never deploy.
begin;
insert into public.teachers(id,code,name,is_active) values('10000000-0000-4000-8000-000000000142','m142-test','M142 Synthetic Counselor',true);
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active)
 values('47000000-0000-4000-8000-000000000142','oidc:'||encode(extensions.digest(convert_to('m142-synthetic-staff-subject','UTF8'),'sha256'),'hex'),'academic_admin',true);
insert into public.m047_staff_sessions(session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at)
 select encode(extensions.digest(convert_to('jurnalgenius:staff-session:v1:m142'||repeat('Z',39),'UTF8'),'sha256'),'hex'),id,role,m047_auth_epoch,now(),now()+interval '1 hour' from m042_audit_prototype.staff_identities where id='47000000-0000-4000-8000-000000000142';
insert into m140_counselor_private.admin_scopes(staff_id,teacher_id,enabled) values('47000000-0000-4000-8000-000000000142','10000000-0000-4000-8000-000000000142',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind)
 select '47000000-0000-4000-8000-000000000142',id,'manage' from public.students where code='M136-OPEN';
-- Synthetic lock probes, never part of deployable candidate.
create function public.m142_test_hold_read(p_digest text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare r jsonb;
begin r:=public.m141_read(p_digest,'list','2027-03-01',null,null);if r is not null then perform pg_sleep(2.5);end if;return r;end;$fn$;
create function public.m142_test_hold_admin(p_digest text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare r jsonb;
begin r:=public.m142_admin_navigation(p_digest,'teachers',null,null);if r->>'success'='true' then perform pg_sleep(2.5);end if;return r;end;$fn$;
create function public.m142_test_admin_scope_held() returns boolean language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select exists(select 1 from pg_locks l join pg_class c on c.oid=l.relation join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='m140_counselor_private' and c.relname='admin_scopes' and l.mode='RowShareLock' and l.granted and l.pid<>pg_backend_pid());
$fn$;
revoke all on function public.m142_test_hold_read(text),public.m142_test_hold_admin(text),public.m142_test_admin_scope_held() from public,anon,authenticated;
grant execute on function public.m142_test_hold_read(text),public.m142_test_hold_admin(text),public.m142_test_admin_scope_held() to service_role;
commit;
notify pgrst,'reload schema';
