-- M-141 SYNTHETIC ONLY. Never deploy credentials or these controls.
begin;
insert into m140_counselor_private.accounts(login,teacher_id,password_hash,enabled)
 values('synthetic.counselor','10000000-0000-4000-8000-000000000072','scrypt-v1:16384:8:1:NeNHvBvan3VCjVPLTGyTVg:rwgwc2W0EVVGVUVzarGK9YzjOoJFiMXnUXoXBvvUvBaZw8YKtXc_JaeVRKR0qxQGZAqVt96B_LkAWchFx50JHg',true);
insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled)
 select '10000000-0000-4000-8000-000000000072',id,'2027-01-01',true from public.students where code='M136-OPEN';
create function public.m141_test_control(p_kind text,p_enabled boolean) returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
begin
 if p_kind='account' then update m140_counselor_private.accounts set enabled=p_enabled where login='synthetic.counselor';
 elsif p_kind='grant' then update m140_counselor_private.grants set enabled=p_enabled where report_month='2027-01-01';
 elsif p_kind='expire' then update m140_counselor_private.sessions set expires_at=clock_timestamp()-interval '1 second';
 elsif p_kind='teacher' then
  perform 1 from public.m082_master_epoch where id=1 for update;
  update public.teachers set is_active=p_enabled where id='10000000-0000-4000-8000-000000000072';
 else raise exception 'M141_TEST_INVALID';end if;
 return found;
end;$fn$;
create function public.m141_test_hold_read(p_digest text) returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare r jsonb;
begin r:=public.m141_read(p_digest,'list','2027-01-01',null,null);if r is not null then perform pg_sleep(2.5);end if;return r;end;$fn$;
revoke all on function public.m141_test_control(text,boolean),public.m141_test_hold_read(text) from public,anon,authenticated;
grant execute on function public.m141_test_control(text,boolean),public.m141_test_hold_read(text) to service_role;
commit;
notify pgrst,'reload schema';
