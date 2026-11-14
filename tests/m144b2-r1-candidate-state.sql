-- Disposable synthetic post-migration state only. No writer barrier opened.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values
 ('47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin',true),
 ('47000000-0000-4000-8000-000000000292','oidc:'||repeat('b',64),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values
 ('47000000-0000-4000-8000-000000000291','20000000-0000-4000-8000-000000000143','read');
insert into m140_counselor_private.accounts(login,teacher_id,password_hash,enabled) values
 ('m144b2.synthetic','10000000-0000-4000-8000-000000000143',repeat('x',120),true);
insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled) values
 ('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','2026-01-01',true);
set local role service_role;
do $seed$
begin
 if public.m138_issue_staff_session(repeat('1',64),'47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin') is distinct from true
 or public.m138_issue_staff_session(repeat('2',64),'47000000-0000-4000-8000-000000000291','oidc:'||repeat('a',64),'academic_admin') is distinct from true
 or public.m138_issue_staff_session(repeat('3',64),'47000000-0000-4000-8000-000000000292','oidc:'||repeat('b',64),'academic_admin') is distinct from true then raise exception 'M144B2_R1_STAFF_ISSUE';end if;
 if public.m138_revoke_staff_session(repeat('2',64)) is distinct from true then raise exception 'M144B2_R1_STAFF_REVOKE';end if;
 if (public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('4',64))->>'issued')::boolean is distinct from true
 or (public.m141_session('issue','m144b2.synthetic',repeat('x',120),repeat('5',64))->>'issued')::boolean is distinct from true then raise exception 'M144B2_R1_COUNSELOR_ISSUE';end if;
 if (public.m141_session('revoke',null,null,repeat('5',64))->>'revoked')::boolean is distinct from true then raise exception 'M144B2_R1_COUNSELOR_REVOKE';end if;
end;$seed$;
reset role;
-- Explicit synthetic expired sessions; historical state carried in backup.
insert into public.m047_staff_sessions(session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at)
 select repeat('6',64),id,role,m047_auth_epoch,statement_timestamp()-interval '2 hours',statement_timestamp()-interval '1 hour' from m042_audit_prototype.staff_identities where id='47000000-0000-4000-8000-000000000291';
insert into m140_counselor_private.sessions(digest,teacher_id,auth_epoch,expires_at)
 select repeat('7',64),id,m140_counselor_epoch,clock_timestamp()-interval '1 hour' from public.teachers where id='10000000-0000-4000-8000-000000000143';
update m042_audit_prototype.staff_identities set active=false where id='47000000-0000-4000-8000-000000000292';
commit;
\echo M144B2_R1_SYNTHETIC_CANDIDATE_STATE_SEEDED
