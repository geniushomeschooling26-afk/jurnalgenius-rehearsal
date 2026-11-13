-- M-049 smoke on disposable PostgreSQL; no persisted school data.
begin;
do $check$
begin
  if not (select relrowsecurity from pg_class
    where oid='public.m049_staff_student_scopes'::regclass)
    or not (select relrowsecurity from pg_class
    where oid='public.m049_synthetic_student_notes'::regclass)
    or has_table_privilege('anon','public.m049_staff_student_scopes','SELECT')
    or has_table_privilege('authenticated','public.m049_synthetic_student_notes','SELECT')
    or has_function_privilege('anon',
      'public.m049_authorize_scoped_object(text,text,uuid,text)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m049_save_synthetic_student_note(text,uuid,text,text)','EXECUTE')
    or has_function_privilege('anon',
      'public.m049_get_synthetic_student_note(text,uuid)','EXECUTE')
    or not has_function_privilege('service_role',
      'public.m049_save_synthetic_student_note(text,uuid,text,text)','EXECUTE')
  then raise exception 'M049_RLS_OR_RPC_GRANT_LEAK';end if;
end;
$check$;

set local role service_role;
do $check$
declare
  admin_digest text:=repeat('a',64);
  auditor_digest text:=repeat('b',64);
  student_a uuid:='20000000-0000-4000-8000-000000000071';
  student_b uuid:='20000000-0000-4000-8000-000000000072';
  result jsonb;
  rejected boolean;
begin
  if not public.m047_issue_staff_session(admin_digest,
    '47000000-0000-4000-8000-000000000001')
    or not public.m047_issue_staff_session(auditor_digest,
    '47000000-0000-4000-8000-000000000002')
  then raise exception 'M049_SESSION_SETUP_FAILED';end if;

  if not public.m049_authorize_scoped_object(admin_digest,'student',student_a,'read')
    or not public.m049_authorize_scoped_object(admin_digest,'student',student_a,'write')
    or public.m049_authorize_scoped_object(admin_digest,'student',student_b,'read')
    or public.m049_authorize_scoped_object(admin_digest,'student',student_b,'write')
    or public.m049_authorize_scoped_object(auditor_digest,'student',student_a,'read')
    or not public.m049_authorize_scoped_object(auditor_digest,'student',student_b,'read')
    or public.m049_authorize_scoped_object(auditor_digest,'student',student_b,'write')
    or public.m049_authorize_scoped_object(auditor_digest,'student',student_b,'export')
  then raise exception 'M049_STUDENT_SCOPE_OR_ROLE_BYPASS';end if;

  if not public.m049_authorize_scoped_object(admin_digest,'draft_archive',
      '49000000-0000-4000-8000-000000000001','export')
    or public.m049_authorize_scoped_object(admin_digest,'draft_archive',
      '49000000-0000-4000-8000-000000000002','export')
    or public.m049_authorize_scoped_object(auditor_digest,'draft_archive',
      '49000000-0000-4000-8000-000000000002','export')
    or not public.m049_authorize_scoped_object(auditor_digest,'draft_archive',
      '49000000-0000-4000-8000-000000000002','read')
    or public.m049_authorize_scoped_object(admin_digest,'draft_archive',
      '49000000-0000-4000-8000-000000000099','read')
  then raise exception 'M049_ARCHIVE_FOREIGN_KEY_SCOPE_BYPASS';end if;

  if not public.m049_authorize_scoped_object(admin_digest,'counselor_report',
      '50000000-0000-4000-8000-000000000071','write')
    or public.m049_authorize_scoped_object(admin_digest,'counselor_report',
      '50000000-0000-4000-8000-000000000072','write')
    or public.m049_authorize_scoped_object(auditor_digest,'counselor_report',
      '50000000-0000-4000-8000-000000000072','write')
  then raise exception 'M049_COUNSELOR_FOREIGN_KEY_SCOPE_BYPASS';end if;

  if public.m049_get_synthetic_student_note(admin_digest,student_b) is not null
    or (public.m049_get_synthetic_student_note(admin_digest,student_a)->>'note')
      <>'M049_TEST_ONLY_A'
    or (public.m049_get_synthetic_student_note(auditor_digest,student_b)->>'note')
      <>'M049_TEST_ONLY_B'
  then raise exception 'M049_READ_BOLA_LEAK';end if;

  if public.m049_save_synthetic_student_note(admin_digest,student_b,
      'm049-denied-student','SHOULD_NOT_PERSIST') is not null
    or public.m049_save_synthetic_student_note(auditor_digest,student_b,
      'm049-denied-auditor','SHOULD_NOT_PERSIST') is not null
    or public.m049_save_synthetic_student_note(repeat('f',64),student_a,
      'm049-denied-unknown','SHOULD_NOT_PERSIST') is not null
  then raise exception 'M049_FORBIDDEN_WRITE_ALLOWED';end if;

  result:=public.m049_save_synthetic_student_note(admin_digest,student_a,
    'm049-first-success','M049_AUDIT_ATOMIC_SUCCESS');
  if result->>'studentId'<>student_a::text
    or (result->>'revision')::integer<>2
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id='m049-first-success' and actor_id=
        '47000000-0000-4000-8000-000000000001')<>1
  then raise exception 'M049_NO_ATOMIC_EVENT';end if;

  -- UNIQUE(request_id,action) must force the entire second mutation to
  -- roll back, not leave an untracked higher-revision note behind.
  rejected:=false;
  begin
    perform public.m049_save_synthetic_student_note(admin_digest,student_a,
      'm049-first-success','M049_MUST_ROLLBACK');
  exception when unique_violation then rejected:=true;
  end;
  if not rejected then raise exception 'M049_DUPLICATE_AUDIT_DID_NOT_FAIL';end if;
  result:=public.m049_get_synthetic_student_note(admin_digest,student_a);
  if result->>'note'<>'M049_AUDIT_ATOMIC_SUCCESS'
    or (result->>'revision')::integer<>2
  then raise exception 'M049_AUDIT_FAILURE_DID_NOT_ROLLBACK_NOTE';end if;
end;
$check$;
reset role;
rollback;
