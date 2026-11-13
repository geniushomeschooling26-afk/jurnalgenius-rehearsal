-- M-074: positive archive creation/reuse, source mismatch, and collision.
-- Run ONLY inside a disposable PostgreSQL 16 container; NO school DB.
-- All synthetic rows and archives must be rolled back.
begin;
insert into public.students(id,code,name,level,category)
values ('20000000-0000-4000-8000-000000000074',
        'M074-STUDENT','M074 Siswa Fiktif','SD','SD');

set local role service_role;
do $m074$
declare
  v_id uuid := '20000000-0000-4000-8000-000000000074';
  v_hash text := repeat('a',64); -- Format-only placeholder; NOT proof of digest!
  v_snapshot jsonb;
  v_changed jsonb;
  v_result jsonb;
  v_first_id text;
  v_count integer;
  v_message text;
begin
  -- Matches the real preview's student/profile/attitude/counselor shape,
  -- using empty default DTO values and an activity-free month.
  v_snapshot := jsonb_build_object(
    'reportType','internal_preview','finalized',false,'issuable',false,
    'student',jsonb_build_object(
      'id',v_id,'code','M074-STUDENT','name','M074 Siswa Fiktif',
      'level','SD','category','SD','isActive',true),
    'month','2026-02',
    'profile',jsonb_build_object(
      'studentId',v_id,'version',0,'nis','','className','',
      'birthPlace','','birthDate','','program','','guardianName','',
      'guardianPhone','','guardianAddress','','registeredOn','',
      'updatedAt',null),
    'attitudes',jsonb_build_object(
      'studentId',v_id,'month','2026-02','version',0,
      'scaleVersion','draft-abcd-v1',
      'kerajinan','','kesopanan','','kedisiplinan','',
      'tanggungJawab','','toleransi','','komunikasi','',
      'updatedAt',null),
    'counselor',null,
    'activities','[]'::jsonb,'activityTruncated',false,
    'journalEntryCount',0,
    'journalEntryCounts',jsonb_build_object(
      'Hadir',0,'Sakit',0,'Izin',0,'Alpa',0),
    'missing',jsonb_build_array('M074 synthetic profile incomplete'),
    'warnings',jsonb_build_array('M074 internal preview only'));

  v_result := public.m058_multisource_archive_candidate(
    v_id,'2026-02-01',v_hash,v_snapshot);
  if v_result->>'success' is distinct from 'true'
    or v_result->>'status' is distinct from 'created'
    or v_result->>'id' is null
  then raise exception 'M074_VALID_ARCHIVE_CREATE_FAILED: %',v_result;end if;
  v_first_id := v_result->>'id';

  v_result := public.m058_multisource_archive_candidate(
    v_id,'2026-02-01',v_hash,v_snapshot);
  if v_result->>'success' is distinct from 'true'
    or v_result->>'status' is distinct from 'reused'
    or v_result->>'id' is distinct from v_first_id
  then raise exception 'M074_ARCHIVE_IDEMPOTENCY_FAILED: %',v_result;end if;

  select count(*) into v_count
  from public.student_report_draft_archives
  where student_id=v_id and report_month='2026-02-01'
    and snapshot_hash=v_hash
    and status='draft' and snapshot_data=v_snapshot;
  if v_count <> 1
  then raise exception 'M074_DUPLICATE_OR_ALTERED_ARCHIVE: %',v_count;end if;

  -- A stale student identity is rejected without adding an archive.
  v_changed := jsonb_set(v_snapshot,'{student,name}',
    to_jsonb('M074 changed fake name'::text));
  v_result := public.m058_multisource_archive_candidate(
    v_id,'2026-02-01',repeat('b',64),v_changed);
  if v_result->>'code' is distinct from 'STUDENT_CHANGED'
  then raise exception 'M074_STALE_STUDENT_ACCEPTED: %',v_result;end if;

  -- Same caller-supplied hash with changed metadata is a collision/tamper.
  -- This tests reuse integrity, NOT the correctness of the supplied SHA-256.
  v_changed := jsonb_set(v_snapshot,'{warnings}',
    jsonb_build_array('M074 changed but schema-valid warning'));
  begin
    perform public.m058_multisource_archive_candidate(
      v_id,'2026-02-01',v_hash,v_changed);
    raise exception 'M074_HASH_COLLISION_WAS_ACCEPTED';
  exception when unique_violation then
    get stacked diagnostics v_message = MESSAGE_TEXT;
    if v_message is distinct from 'M058_ARCHIVE_HASH_COLLISION_OR_TAMPER'
    then raise;end if;
  end;

  select count(*) into v_count
  from public.student_report_draft_archives
  where student_id=v_id and report_month='2026-02-01';
  if v_count <> 1
  then raise exception 'M074_ARCHIVE_COUNT_AFTER_REJECTIONS: %',v_count;end if;
  raise notice 'M074 positive/idempotent SQL cases passed; rollback follows';
end;
$m074$;
reset role;
rollback;
