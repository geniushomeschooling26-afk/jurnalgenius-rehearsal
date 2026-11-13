-- Verifies actual committed HTTP/PostgREST M-050 test outcomes in SQL.
-- This script runs ONLY in disposable CI after the M-050 concurrency test.
do $check$
declare
  v_student uuid:='20000000-0000-4000-8000-000000000071';
  v_successes integer;
  v_cas_successes integer;
begin
  if (select revision from public.m049_synthetic_student_notes
      where student_id=v_student)<>3
    or (select note from public.m049_synthetic_student_notes
      where student_id=v_student) not like 'M050_WRITER_%'
  then raise exception 'M050_CONCURRENT_NOTE_REVISION_INCONSISTENT';end if;

  if (select count(*) from public.m050_synthetic_save_requests
      where request_id='m050-concurrent-duplicate')<>1
    or (select result_revision from public.m050_synthetic_save_requests
      where request_id='m050-concurrent-duplicate')<>2
    or (select count(*) from m042_audit_prototype.academic_action_events
      where request_id='m050-concurrent-duplicate')<>1
  then raise exception 'M050_IDEMPOTENT_REPLAY_RECORDED_MULTIPLE_WRITES';end if;

  select count(*) into v_cas_successes
  from public.m050_synthetic_save_requests
  where request_id like 'm050-cas-%' and result_revision=3;
  select count(*) into v_successes
  from m042_audit_prototype.academic_action_events
  where request_id like 'm050-cas-%' and action='academic_profile_save';
  if v_cas_successes<>1 or v_successes<>1 then
    raise exception 'M050_CAS_RACE_AUDIT_COUNT_MISMATCH';end if;

  if exists(select 1 from public.m050_synthetic_save_requests
      where request_id in ('m050-session-revocation-race',
        'm050-grant-revocation-race','m050-stale-after-race',
        'm050-forbidden-auditor','m050-forbidden-student'))
    or exists(select 1 from m042_audit_prototype.academic_action_events
      where request_id in ('m050-session-revocation-race',
        'm050-grant-revocation-race','m050-stale-after-race',
        'm050-forbidden-auditor','m050-forbidden-student'))
  then raise exception 'M050_DENIED_TRANSACTION_CREATED_AUDIT_OR_CLAIM';end if;

  if (select grant_kind from public.m049_staff_student_scopes
      where staff_id='47000000-0000-4000-8000-000000000001'
        and student_id=v_student)<>'read'
  then raise exception 'M050_GRANT_REVOKE_NOT_COMMITTED';end if;

  raise notice 'M050 verified: 12 replay calls -> 1 write+audit, 8 CAS -> 1 write+audit, blocked revocation mutations -> 0';
end;
$check$;
