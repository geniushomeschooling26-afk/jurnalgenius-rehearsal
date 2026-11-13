-- M-050 disposable PostgreSQL smoke. All changes rolled back.
begin;
do $check$
begin
  if not (select relrowsecurity from pg_class
      where oid='public.m050_synthetic_save_requests'::regclass)
    or has_table_privilege('anon','public.m050_synthetic_save_requests','SELECT')
    or has_table_privilege('authenticated','public.m050_synthetic_save_requests','INSERT')
    or has_table_privilege('service_role','public.m050_synthetic_save_requests','DELETE')
    or has_column_privilege('service_role','public.m050_synthetic_save_requests','note','UPDATE')
    or not has_column_privilege('service_role','public.m050_synthetic_save_requests','result_revision','UPDATE')
    or has_function_privilege('anon',
      'public.m050_save_synthetic_note_once(text,uuid,text,integer,text)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m050_save_synthetic_note_once(text,uuid,text,integer,text)','EXECUTE')
    or not has_function_privilege('service_role',
      'public.m050_save_synthetic_note_once(text,uuid,text,integer,text)','EXECUTE')
  then raise exception 'M050_BROKEN_RLS_OR_FUNCTION_GRANTS'; end if;
end;
$check$;

set local role service_role;
do $check$
declare
  v_digest text:=repeat('e',64);
  v_student uuid:='20000000-0000-4000-8000-000000000071';
  v_result jsonb;
  v_rejected boolean;
begin
  if not public.m047_issue_staff_session(v_digest,
      '47000000-0000-4000-8000-000000000001')
  then raise exception 'M050_SESSION_SETUP_FAILED';end if;

  v_result:=public.m050_save_synthetic_note_once(v_digest,v_student,
    'm050-initial-smoke',1,'M050_TEST_FIRST');
  if v_result->>'status'<>'created' or (v_result->>'revision')::int<>2
    or (select count(*) from m042_audit_prototype.academic_action_events
       where request_id='m050-initial-smoke')<>1
  then raise exception 'M050_FIRST_WRITE_OR_AUDIT_FAILED';end if;

  v_result:=public.m050_save_synthetic_note_once(v_digest,v_student,
    'm050-initial-smoke',1,'M050_TEST_FIRST');
  if v_result->>'status'<>'reused' or (v_result->>'revision')::int<>2
    or (select count(*) from m042_audit_prototype.academic_action_events
       where request_id='m050-initial-smoke')<>1
    or (select revision from public.m049_synthetic_student_notes
       where student_id=v_student)<>2
  then raise exception 'M050_REPLAY_MUTATED_NOTE';end if;

  v_rejected:=false;
  begin
    perform public.m050_save_synthetic_note_once(v_digest,v_student,
      'm050-initial-smoke',1,'M050_WRONG_PAYLOAD');
  exception when unique_violation then v_rejected:=true;
  end;
  if not v_rejected then raise exception 'M050_KEY_PAYLOAD_REUSE_ALLOWED';end if;

  v_rejected:=false;
  begin
    perform public.m050_save_synthetic_note_once(v_digest,v_student,
      'm050-stale-revision',1,'M050_STALE_ATTEMPT');
  exception when check_violation then v_rejected:=true;
  end;
  if not v_rejected
    or (select count(*) from public.m050_synthetic_save_requests
      where request_id='m050-stale-revision')<>0
  then raise exception 'M050_STALE_REVISION_CLAIM_PERSISTED';end if;

  -- Pre-fill M-042 audit event using predecessor transaction, then force
  -- a collision inside M-050 *after* it has updated the note. The note and
  -- new idempotency claim must both roll back.
  v_result:=public.m049_save_synthetic_student_note(v_digest,v_student,
    'm050-audit-collision','M050_AUDIT_SETUP');
  if (v_result->>'revision')::int<>3 then
    raise exception 'M050_AUDIT_COLLISION_SETUP_FAILED';end if;
  v_rejected:=false;
  begin
    perform public.m050_save_synthetic_note_once(v_digest,v_student,
      'm050-audit-collision',3,'M050_UNAUDITED_MUST_ROLLBACK');
  exception when unique_violation then v_rejected:=true;
  end;
  if not v_rejected
    or (select count(*) from public.m050_synthetic_save_requests
      where request_id='m050-audit-collision')<>0
    or (select revision from public.m049_synthetic_student_notes
      where student_id=v_student)<>3
    or (select note from public.m049_synthetic_student_notes
      where student_id=v_student)<>'M050_AUDIT_SETUP'
  then raise exception 'M050_AUDIT_FAILURE_NOT_ATOMIC';end if;

  if public.m050_save_synthetic_note_once(repeat('f',64),v_student,
    'm050-unknown-user',3,'M050_DENIED') is not null
    or public.m050_save_synthetic_note_once(v_digest,
      '20000000-0000-4000-8000-000000000072',
      'm050-wrong-student',1,'M050_DENIED') is not null
  then raise exception 'M050_BOLA_SCOPE_BYPASS';end if;
end;
$check$;
reset role;
rollback;
