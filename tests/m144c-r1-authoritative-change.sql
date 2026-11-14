-- Authoritative post-backup source changes; synthetic fixtures only.
begin;
update m042_audit_prototype.staff_identities set active=false where id='47000000-0000-4000-8000-000000000291';
update m140_counselor_private.accounts set password_hash=repeat('y',120) where teacher_id='10000000-0000-4000-8000-000000000143';
update m143_teacher_private.accounts set password_hash='scrypt-v1:16384:8:1:'||repeat('E',22)||':'||repeat('F',86) where teacher_id='10000000-0000-4000-8000-000000000143';
update m140_counselor_private.grants set enabled=false where teacher_id='10000000-0000-4000-8000-000000000143' and student_id='20000000-0000-4000-8000-000000000143' and report_month='2026-01-01';
update m143_teacher_private.assignments set enabled=false where (teacher_id,student_id,subject_id,report_month) in (('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-01'),('10000000-0000-4000-8000-000000000191','20000000-0000-4000-8000-000000001433','30000000-0000-4000-8000-000000001433','2026-01-01'));
commit;
-- Trusted source observation: fixed synthetic scope, no password hashes emitted.
do $check$
begin
 if not exists(select 1 from m042_audit_prototype.staff_identities where id='47000000-0000-4000-8000-000000000291' and not active)
 or not exists(select 1 from m140_counselor_private.accounts where teacher_id='10000000-0000-4000-8000-000000000143' and password_hash=repeat('y',120) and enabled)
 or not exists(select 1 from m143_teacher_private.accounts where teacher_id='10000000-0000-4000-8000-000000000143' and password_hash='scrypt-v1:16384:8:1:'||repeat('E',22)||':'||repeat('F',86) and enabled)
 or not exists(select 1 from m140_counselor_private.grants where teacher_id='10000000-0000-4000-8000-000000000143' and student_id='20000000-0000-4000-8000-000000000143' and report_month='2026-01-01' and not enabled)
 or (select count(*) from m143_teacher_private.assignments where (teacher_id,student_id,subject_id,report_month) in (('10000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','30000000-0000-4000-8000-000000001433','2026-01-01'),('10000000-0000-4000-8000-000000000191','20000000-0000-4000-8000-000000001433','30000000-0000-4000-8000-000000001433','2026-01-01')) and not enabled)<>2 then raise exception 'M144C_R1_SOURCE_STATE';end if;
end;$check$;
select '{"kind":"SYNTHETIC_DENY_ONLY_CHECKPOINT_V1","staffDisabled":["47000000-0000-4000-8000-000000000291"],"counselorCredentialChanged":["10000000-0000-4000-8000-000000000143"],"teacherCredentialChanged":["10000000-0000-4000-8000-000000000143"],"counselorGrantsRevoked":[{"teacher":"10000000-0000-4000-8000-000000000143","student":"20000000-0000-4000-8000-000000000143","month":"2026-01-01"}],"teacherAssignmentsRevoked":[{"teacher":"10000000-0000-4000-8000-000000000143","student":"20000000-0000-4000-8000-000000000143","subject":"30000000-0000-4000-8000-000000001433","month":"2026-01-01"},{"teacher":"10000000-0000-4000-8000-000000000191","student":"20000000-0000-4000-8000-000000001433","subject":"30000000-0000-4000-8000-000000001433","month":"2026-01-01"}]}'::jsonb;
