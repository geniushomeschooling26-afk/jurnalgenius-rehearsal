-- Caller verifies signed exact-scope checkpoint before executing. No grants or credential transfer.
-- Static SQL intentionally bound to reviewed synthetic scope; no arbitrary checkpoint SQL interpolation.
lock table m042_audit_prototype.staff_identities,public.m047_staff_sessions,m140_counselor_private.accounts,m140_counselor_private.sessions,m140_counselor_private.grants,m143_teacher_private.accounts,m143_teacher_private.sessions,m143_teacher_private.assignments,m138_auth_private.m045_oidc_attempts in access exclusive mode;
do $pre$
begin
 if current_user<>'postgres' or session_user<>'postgres' or exists(select 1 from pg_roles where rolname=current_user and rolsuper) then raise exception 'M144C_R1_CONTEXT';end if;
 if not exists(select 1 from m140_counselor_private.control where singleton and not writes_open) or not exists(select 1 from m140_counselor_private.admin_control where singleton and not enabled) or not exists(select 1 from m143_sheet_private.control where singleton and not enabled) then raise exception 'M144C_R1_HOLD';end if;
 if not exists(select 1 from m042_audit_prototype.staff_identities where id='47000000-0000-4000-8000-000000000291' and provider_subject='oidc:'||repeat('a',64) and role='academic_admin')
 or not exists(select 1 from m140_counselor_private.accounts where teacher_id='10000000-0000-4000-8000-000000000143' and login='m144b2.synthetic')
 or not exists(select 1 from m143_teacher_private.accounts where teacher_id='10000000-0000-4000-8000-000000000143' and login='m144c.changed')
 or not exists(select 1 from m140_counselor_private.grants where teacher_id='10000000-0000-4000-8000-000000000143' and student_id='20000000-0000-4000-8000-000000000143' and report_month='2026-01-01')
 or (select count(*) from m143_teacher_private.assignments where (teacher_id,student_id,subject_id,report_month) in (('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-01'),('10000000-0000-4000-8000-000000000191','20000000-0000-4000-8000-000000001433','30000000-0000-4000-8000-000000001433','2026-01-01')))<>2 then raise exception 'M144C_R1_SCOPE_MISMATCH';end if;
end;$pre$;
update m042_audit_prototype.staff_identities set active=false where id='47000000-0000-4000-8000-000000000291' and active;
update m140_counselor_private.accounts set enabled=false where teacher_id='10000000-0000-4000-8000-000000000143' and enabled;
\if :inject_failure
do $fault$ begin raise exception 'M144C_R1_INJECTED_AFTER_COUNSELOR';end;$fault$;
\endif
update m143_teacher_private.accounts set enabled=false where teacher_id='10000000-0000-4000-8000-000000000143' and enabled;
update m140_counselor_private.grants set enabled=false where teacher_id='10000000-0000-4000-8000-000000000143' and student_id='20000000-0000-4000-8000-000000000143' and report_month='2026-01-01' and enabled;
update m143_teacher_private.assignments set enabled=false where (teacher_id,student_id,subject_id,report_month) in (('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-01'),('10000000-0000-4000-8000-000000000191','20000000-0000-4000-8000-000000001433','30000000-0000-4000-8000-000000001433','2026-01-01')) and enabled;
update public.m047_staff_sessions set revoked_at=greatest(clock_timestamp(),created_at) where revoked_at is null;
update m140_counselor_private.sessions set revoked_at=clock_timestamp() where revoked_at is null;
update m143_teacher_private.sessions set revoked_at=clock_timestamp() where revoked_at is null;
delete from m138_auth_private.m045_oidc_attempts;
do $post$
begin
 if exists(select 1 from m042_audit_prototype.staff_identities where id='47000000-0000-4000-8000-000000000291' and active)
 or exists(select 1 from m140_counselor_private.accounts where teacher_id='10000000-0000-4000-8000-000000000143' and enabled)
 or exists(select 1 from m143_teacher_private.accounts where teacher_id='10000000-0000-4000-8000-000000000143' and enabled)
 or exists(select 1 from m140_counselor_private.grants where teacher_id='10000000-0000-4000-8000-000000000143' and student_id='20000000-0000-4000-8000-000000000143' and report_month='2026-01-01' and enabled)
 or exists(select 1 from m143_teacher_private.assignments where (teacher_id,student_id,subject_id,report_month) in (('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-01'),('10000000-0000-4000-8000-000000000191','20000000-0000-4000-8000-000000001433','30000000-0000-4000-8000-000000001433','2026-01-01')) and enabled)
 or exists(select 1 from public.m047_staff_sessions where revoked_at is null)
 or exists(select 1 from m140_counselor_private.sessions where revoked_at is null)
 or exists(select 1 from m143_teacher_private.sessions where revoked_at is null)
 or exists(select 1 from m138_auth_private.m045_oidc_attempts) then raise exception 'M144C_R1_INCOMPLETE';end if;
end;$post$;
