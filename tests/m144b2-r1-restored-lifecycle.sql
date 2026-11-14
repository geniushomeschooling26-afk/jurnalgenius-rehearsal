-- Execute after candidate restore as migration admin; all probes in rollback.
begin;
do $guard$
begin
 if exists(select 1 from m140_counselor_private.control where writes_open) or exists(select 1 from m143_sheet_private.control where enabled) or exists(select 1 from m140_counselor_private.admin_control where enabled) then raise exception 'M144B2_R1_WRITER_OPEN';end if;
end;$guard$;
set local role service_role;
do $check$
declare x jsonb;
begin
 if public.m138_resolve_staff_session(repeat('1',64)) is distinct from jsonb_build_object('staffId','47000000-0000-4000-8000-000000000291','role','academic_admin')
 or public.m138_resolve_staff_session(repeat('2',64)) is not null
 or public.m138_resolve_staff_session(repeat('3',64)) is not null
 or public.m138_resolve_staff_session(repeat('6',64)) is not null then raise exception 'M144B2_R1_STAFF_RESTORE';end if;
 if public.m138_issue_staff_session(repeat('1',64),'47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin') is distinct from false then raise exception 'M144B2_R1_REPLAY';end if;
 if public.m141_read(repeat('4',64),'bootstrap',null,null,null) is distinct from '{"authenticated":true}'::jsonb
 or public.m141_read(repeat('5',64),'bootstrap',null,null,null) is not null
 or public.m141_read(repeat('7',64),'bootstrap',null,null,null) is not null then raise exception 'M144B2_R1_COUNSELOR_RESTORE';end if;
 x:=public.m141_read(repeat('4',64),'detail','2026-01-01','20000000-0000-4000-8000-000000000143',null);
 if x is null or jsonb_array_length(x->'rows') is distinct from 1 then raise exception 'M144B2_R1_GRANT_RESTORE';end if;
 x:=public.m141_read(repeat('4',64),'detail','2026-02-01','20000000-0000-4000-8000-000000000143',null);
 if x is not null and coalesce(jsonb_array_length(x->'rows'),0)<>0 then raise exception 'M144B2_R1_GRANT_ESCAPE';end if;
 x:=public.m140_guarded_counselor_write(repeat('4',64),'create','{"studentId":"20000000-0000-4000-8000-000000000143","month":"2026-02-01","behaviorDescription":"synthetic","followUpPlan":"synthetic"}','m144b2-r1-denied');
 if x is distinct from '{"success":false,"code":"COUNSELOR_WRITES_BLOCKED"}'::jsonb then raise exception 'M144B2_R1_WRITER_DENIAL';end if;
 if public.m138_revoke_staff_session(repeat('1',64)) is distinct from true or public.m138_resolve_staff_session(repeat('1',64)) is not null then raise exception 'M144B2_R1_STAFF_REVOKE';end if;
 if (public.m141_session('revoke',null,null,repeat('4',64))->>'revoked')::boolean is distinct from true or public.m141_read(repeat('4',64),'bootstrap',null,null,null) is not null then raise exception 'M144B2_R1_COUNSELOR_REVOKE';end if;
end;$check$;
reset role;
set local role authenticated;
do $deny$
begin
 begin perform public.m138_resolve_staff_session(repeat('1',64));raise exception 'M144B2_R1_BROWSER_STAFF_ALLOWED';exception when insufficient_privilege then null;end;
 begin perform public.m141_read(repeat('4',64),'bootstrap',null,null,null);raise exception 'M144B2_R1_BROWSER_COUNSELOR_ALLOWED';exception when insufficient_privilege then null;end;
end;$deny$;
reset role;
set local role service_role;
do $deny$
begin
 begin update public.counselor_reports set version=version+1 where false;raise exception 'M144B2_R1_DIRECT_DML_ALLOWED';exception when insufficient_privilege then null;end;
 begin perform 1 from m140_counselor_private.accounts;raise exception 'M144B2_R1_PRIVATE_ACCOUNT_ALLOWED';exception when insufficient_privilege then null;end;
end;$deny$;
reset role;
rollback;
\echo M144B2_R1_RESTORED_SESSION_GRANT_WRITER_ACL_PASS
