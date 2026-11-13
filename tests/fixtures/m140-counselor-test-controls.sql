-- M-140 synthetic-only test controls. Never deploy.
begin;
-- Use the active student created by M-136 (gate already initialized).
insert into m140_counselor_private.sessions(digest,teacher_id,auth_epoch,expires_at)
 select encode(extensions.digest(convert_to('jurnalgenius:counselor-write:v1:'||rtrim(translate(encode(decode(repeat('8c',32),'hex'),'base64'),'+/','-_'),'='),'UTF8'),'sha256'),'hex'),
 id,m140_counselor_epoch,clock_timestamp()+interval '1 hour'
 from public.teachers where id='10000000-0000-4000-8000-000000000072' and is_active;
insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled)
 select '10000000-0000-4000-8000-000000000072',id,'2026-12-01',true from public.students where code='M136-OPEN' and is_active;
do $check$ begin
 if (select count(*) from m140_counselor_private.sessions)<>1 or (select count(*) from m140_counselor_private.grants)<>1 then raise exception 'M140_TEST_SEED_MISSING';end if;
end;$check$;
create function public.m140_test_control(p_kind text,p_enabled boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
begin
 if p_enabled is null then raise exception 'M140_TEST_INVALID';end if;
 if p_kind='barrier' then update m140_counselor_private.control set writes_open=p_enabled where singleton;
 elsif p_kind='grant' then update m140_counselor_private.grants set enabled=p_enabled;
 elsif p_kind='revoke' and p_enabled then update m140_counselor_private.sessions set revoked_at=clock_timestamp() where revoked_at is null;
 else raise exception 'M140_TEST_INVALID';end if;
 return found;
end;
$fn$;
create function public.m140_test_hold_write(p_session_digest text,p_action text,p_payload jsonb,p_request_id text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare v jsonb;
begin
 v:=public.m140_guarded_counselor_write(p_session_digest,p_action,p_payload,p_request_id);
 if v->>'success'='true' then perform pg_sleep(2.5);end if;
 return v;
end;
$fn$;
create function public.m140_test_gate_held()
returns boolean language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select exists(select 1 from pg_locks l join pg_class c on c.oid=l.relation join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='m140_counselor_private' and c.relname='grants' and l.mode='RowShareLock' and l.granted and l.pid<>pg_backend_pid());
$fn$;
revoke all on function public.m140_test_control(text,boolean),public.m140_test_hold_write(text,text,jsonb,text),public.m140_test_gate_held() from public,anon,authenticated;
grant execute on function public.m140_test_control(text,boolean),public.m140_test_hold_write(text,text,jsonb,text),public.m140_test_gate_held() to service_role;
commit;
notify pgrst,'reload schema';
