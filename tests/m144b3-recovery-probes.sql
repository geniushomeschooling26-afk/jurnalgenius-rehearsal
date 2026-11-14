-- Run only after successful committed recovery barrier. Roll back fresh synthetic probes.
begin;
set local role service_role;
do $probe$
declare d text; ms bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint; v jsonb;
begin
 foreach d in array array[repeat('1',64),repeat('2',64),repeat('3',64),repeat('6',64)] loop
 if public.m138_resolve_staff_session(d) is not null then raise exception 'M144B3_OLD_STAFF_ACCEPTED';end if;end loop;
 foreach d in array array[repeat('4',64),repeat('5',64),repeat('7',64)] loop
 if public.m141_read(d,'bootstrap',null,null,null) is not null then raise exception 'M144B3_OLD_COUNSELOR_ACCEPTED';end if;end loop;
 foreach d in array array[repeat('8',64),repeat('9',64)] loop
 if public.m138_consume_oidc_attempt(d,repeat('a',64)) is not null then raise exception 'M144B3_OLD_ATTEMPT_ACCEPTED';end if;end loop;
 if public.m138_issue_staff_session(repeat('1',64),'47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin') is distinct from false then raise exception 'M144B3_STAFF_REPLAY';end if;
 begin
 perform public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('4',64));
 raise exception 'M144B3_COUNSELOR_REPLAY';
 exception when unique_violation then null;end;
 if public.m138_issue_staff_session(repeat('b',64),'47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin') is distinct from true
 or public.m138_resolve_staff_session(repeat('b',64)) is null then raise exception 'M144B3_FRESH_STAFF';end if;
 if (public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('c',64))->>'issued')::boolean is distinct from true
 or public.m141_read(repeat('c',64),'bootstrap',null,null,null) is null then raise exception 'M144B3_FRESH_COUNSELOR';end if;
 v:=public.m141_read(repeat('c',64),'detail','2026-01-01','20000000-0000-4000-8000-000000000143',null);
 if jsonb_array_length(v->'rows') is distinct from 1 then raise exception 'M144B3_SCOPED_GRANT';end if;
 v:=public.m140_guarded_counselor_write(repeat('c',64),'create','{"studentId":"20000000-0000-4000-8000-000000000143","month":"2026-02-01","behaviorDescription":"synthetic","followUpPlan":"synthetic"}','m144b3-denied');
 if v is distinct from '{"success":false,"code":"COUNSELOR_WRITES_BLOCKED"}'::jsonb then raise exception 'M144B3_WRITER';end if;
 if public.m138_create_oidc_attempt(jsonb_build_object('stateDigest',repeat('d',64),'bindingDigest',repeat('e',64),'nonce',repeat('N',43),'codeVerifier',repeat('V',43),'issuer','https://synthetic.invalid/auth/v1','clientId','synthetic-b3','redirectUri','https://synthetic.invalid/callback','createdAt',ms,'expiresAt',ms+300000)) is distinct from true then raise exception 'M144B3_FRESH_ATTEMPT';end if;
 if public.m138_consume_oidc_attempt(repeat('d',64),repeat('f',64)) is not null then raise exception 'M144B3_WRONG_BINDING';end if;
 if public.m138_consume_oidc_attempt(repeat('d',64),repeat('e',64)) is null or public.m138_consume_oidc_attempt(repeat('d',64),repeat('e',64)) is not null then raise exception 'M144B3_ATTEMPT_ONCE';end if;
end;$probe$;
reset role;
rollback;
\echo M144B3_OLD_DENIED_FRESH_CONTRACTS_PASS
