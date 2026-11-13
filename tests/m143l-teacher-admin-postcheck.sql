begin read only;
do $check$
declare t uuid:='10000000-0000-4000-8000-000000001442';a uuid:='47000000-0000-4000-8000-000000001442';s uuid:='20000000-0000-4000-8000-000000000143';sub uuid:='30000000-0000-4000-8000-000000001433';
begin
 if not exists(select 1 from m143_teacher_private.accounts where teacher_id=t and login='m143-e2-browser' and enabled and admin_revision=3 and password_hash like 'scrypt-v1:%') then raise exception 'M143L_ACCOUNT';end if;
 if not exists(select 1 from m143_teacher_private.assignments where teacher_id=t and student_id=s and subject_id=sub and report_month='2028-01-01' and not enabled and admin_revision=1) then raise exception 'M143L_ASSIGNMENT';end if;
 if not exists(select 1 from public.journals where teacher_id=t and material='M143E2 provisioned teacher lesson' and journal_date='2028-01-01') then raise exception 'M143L_JOURNAL';end if;
 if (select count(*) from public.m143_teacher_admin_audits where teacher_id=t and actor_id=a)<>6 or exists(select 1 from public.m143_teacher_admin_audits where teacher_id=t and actor_id<>a) then raise exception 'M143L_AUDIT';end if;
 if (select count(*) from m143_teacher_private.sessions where teacher_id=t and revoked_at is not null)<>2 or exists(select 1 from m143_teacher_private.sessions where teacher_id=t and revoked_at is null) or exists(select 1 from public.m047_staff_sessions where staff_id=a and revoked_at is null) then raise exception 'M143L_SESSION';end if;
end;$check$;
rollback;
\echo M-143E2 observer PASS: browser-generated credential lifecycle, exact assignment, journal, six audit rows and revoked sessions
