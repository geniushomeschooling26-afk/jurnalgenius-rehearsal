-- M-138 SYNTHETIC CONTROLS ONLY. Never deploy. Fixed disposable identities.
begin;
-- Fresh fixed synthetic identity: one explicit student grant, no global grants.
-- Existing historical admin scopes are intentionally left unchanged.
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active)
values('47000000-0000-4000-8000-000000000138','oidc:'||
 encode(extensions.digest(convert_to('https://jbalmcdlclnipljkurpe.supabase.co/auth/v1','UTF8')||decode('00','hex')||convert_to('m138-scoped-admin','UTF8'),'sha256'),'hex'),
 'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind)
values('47000000-0000-4000-8000-000000000138','20000000-0000-4000-8000-000000000071','manage');
insert into public.m124_student_create_grants(staff_id,category,grant_kind)
select '47000000-0000-4000-8000-000000000138'::uuid,s.category,'manage' from public.students s
where s.id='20000000-0000-4000-8000-000000000071'::uuid;
create function public.m138_test_set_staff(p_kind text)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
begin
 if p_kind not in ('admin','auditor','inactive','rebind') then raise exception 'M138_INVALID_TEST_KIND';end if;
 update m042_audit_prototype.staff_identities set
  role=case when p_kind='auditor' then 'academic_auditor' else 'academic_admin' end,
  active=p_kind<>'inactive',
  provider_subject=case when p_kind='rebind' then 'oidc:'||repeat('f',64)
   else 'oidc:'||encode(extensions.digest(convert_to('https://jbalmcdlclnipljkurpe.supabase.co/auth/v1','UTF8')||decode('00','hex')||convert_to('m138-scoped-admin','UTF8'),'sha256'),'hex') end
 where id='47000000-0000-4000-8000-000000000138';
 return found;
end;
$fn$;
revoke all on function public.m138_test_set_staff(text) from public,anon,authenticated;
grant execute on function public.m138_test_set_staff(text) to service_role;
commit;
notify pgrst,'reload schema';
