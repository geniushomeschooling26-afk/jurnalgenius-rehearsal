begin;
set local role service_role;
do $probe$
declare v jsonb;
begin
 if public.m138_lookup_staff('oidc:'||repeat('a',64)) is not null or public.m138_issue_staff_session(repeat('c',64),'47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin') is distinct from false or public.m138_resolve_staff_session(repeat('1',64)) is not null then raise exception 'M144C_R1_STAFF_RESURRECTED';end if;
 if public.m141_session('lookup','m144b2.synthetic',null,null) is not null or public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('c',64)) is not null or public.m141_session('issue','m144b2.synthetic',repeat('y',120),repeat('c',64)) is not null or public.m141_read(repeat('4',64),'bootstrap',null,null,null) is not null then raise exception 'M144C_R1_COUNSELOR_RESURRECTED';end if;
 if public.m143_teacher_session('lookup','m144c.changed',null,null) is not null or public.m143_teacher_session('issue','m144c.changed','scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86),repeat('c',64)) is not null or public.m143_teacher_read(repeat('a',64),'bootstrap',null,null,null,null) is not null or public.m143_teacher_read(repeat('b',64),'bootstrap',null,null,null,null) is not null then raise exception 'M144C_R1_TEACHER_RESURRECTED';end if;
 if (public.m143_teacher_session('issue','m144c.scope','scrypt-v1:16384:8:1:'||repeat('C',22)||':'||repeat('D',86),repeat('d',64))->>'issued')::boolean is distinct from true then raise exception 'M144C_R1_UNRELATED_ACCOUNT';end if;
 v:=public.m143_teacher_read(repeat('d',64),'roster','2026-01-01','30000000-0000-4000-8000-000000001433',null,null);
 if jsonb_array_length(v->'rows') is distinct from 0 then raise exception 'M144C_R1_ASSIGNMENT_RESURRECTED';end if;
 if public.m138_consume_oidc_attempt(repeat('8',64),repeat('a',64)) is not null then raise exception 'M144C_R1_ATTEMPT';end if;
end;$probe$;
reset role;
-- Test-only fresh safe credential enrollment inside rollback, independently prove grant denial.
update m140_counselor_private.accounts set password_hash=repeat('y',120),enabled=true where teacher_id='10000000-0000-4000-8000-000000000143';
set local role service_role;
do $grant$
declare v jsonb;
begin
 if public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('e',64)) is not null or (public.m141_session('issue','m144b2.synthetic',repeat('y',120),repeat('e',64))->>'issued')::boolean is distinct from true then raise exception 'M144C_R1_CREDENTIAL_TEST';end if;
 v:=public.m141_read(repeat('e',64),'detail','2026-01-01','20000000-0000-4000-8000-000000000143',null);
 if v is not null and coalesce(jsonb_array_length(v->'rows'),0)<>0 then raise exception 'M144C_R1_GRANT_RESURRECTED';end if;
 v:=public.m140_guarded_counselor_write(repeat('e',64),'create','{"studentId":"20000000-0000-4000-8000-000000000143","month":"2026-02-01","behaviorDescription":"synthetic","followUpPlan":"synthetic"}','m144c-r1-denied');
 if v is distinct from '{"success":false,"code":"COUNSELOR_WRITES_BLOCKED"}'::jsonb then raise exception 'M144C_R1_WRITER';end if;
end;$grant$;
reset role;
rollback;
\echo M144C_R1_OLD_ACCESS_DENIED_FRESH_SCOPE_PASS
