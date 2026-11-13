-- M-058 SQL smoke runs only on disposable CI PostgreSQL, ROLLBACK.
-- Validates grants and failures BEFORE any live PostgREST test.
begin;
do $smoke$
begin
  if has_function_privilege('anon',
    'public.m058_multisource_archive_candidate(uuid,date,text,jsonb)','EXECUTE')
    or has_function_privilege('authenticated',
    'public.m058_multisource_archive_candidate(uuid,date,text,jsonb)','EXECUTE')
    or not has_function_privilege('service_role',
    'public.m058_multisource_archive_candidate(uuid,date,text,jsonb)','EXECUTE')
  then raise exception 'M058_RPC_GRANT_LEAK';end if;
end;
$smoke$;
set local role service_role;
do $smoke$
declare
  v_json jsonb;
  v_field text;
  v_base jsonb:=jsonb_build_object(
    'reportType','internal_preview','finalized',false,'issuable',false,
    'activityTruncated',false,
    'student',jsonb_build_object('id','20000000-0000-4000-8000-000000000071'),
    'month','2026-02',
    'profile',jsonb_build_object('studentId',
      '20000000-0000-4000-8000-000000000071','version',0),
    'attitudes',jsonb_build_object('studentId',
      '20000000-0000-4000-8000-000000000071','month','2026-02','version',0),
    'activities','[]'::jsonb,'journalEntryCount',0,
    'journalEntryCounts','{}'::jsonb,
    'missing','[]'::jsonb,'warnings','[]'::jsonb,'counselor','null'::jsonb
  );
begin
  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071',
    '2026-02-01','c',jsonb_build_object('reportType','internal_preview'));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M058_MALFORMED_ARCHIVE_WAS_ACCEPTED';end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071',
    '2026-02-14',repeat('a',64),jsonb_build_object(
      'reportType','internal_preview','finalized',false,'issuable',false,
      'student',jsonb_build_object('id','20000000-0000-4000-8000-000000000071'),
      'month','2026-02','activityTruncated',false,
      'activities','[]'::jsonb,'profile','{}'::jsonb,
      'attitudes','{}'::jsonb,'journalEntryCounts','{}'::jsonb,
      'missing','[]'::jsonb,'warnings','[]'::jsonb
    ));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M058_PARTIAL_MONTH_WAS_ACCEPTED';end if;

  -- A missing JSONB key yields SQL NULL. IF NULL must not skip rejection.
  for v_field in select unnest(array[
    'reportType','finalized','issuable','activityTruncated','student',
    'month','profile','attitudes','activities','journalEntryCounts',
    'missing','warnings','counselor','journalEntryCount'
  ]) loop
    v_json:=public.m058_multisource_archive_candidate(
      '20000000-0000-4000-8000-000000000071','2026-02-01',
      repeat('a',64),v_base-v_field);
    if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
      raise exception 'M058_MISSING_KEY_ACCEPTED: % / %',v_field,v_json;
    end if;
  end loop;
  for v_field in select unnest(array[
    'finalized','issuable','activityTruncated','profile','attitudes',
    'activities','journalEntryCounts','missing','warnings'
  ]) loop
    v_json:=public.m058_multisource_archive_candidate(
      '20000000-0000-4000-8000-000000000071','2026-02-01',
      repeat('b',64),jsonb_set(v_base,array[v_field],'null'::jsonb));
    if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
      raise exception 'M058_NULL_KEY_ACCEPTED: % / %',v_field,v_json;
    end if;
  end loop;

  -- Reject JSON string "false", numeric flags and string versions
  -- even when ->> would previously compare equal to valid text.
  for v_field in select unnest(array[
    'finalized','issuable','activityTruncated'
  ]) loop
    v_json:=public.m058_multisource_archive_candidate(
      '20000000-0000-4000-8000-000000000071','2026-02-01',
      repeat('c',64),jsonb_set(v_base,array[v_field],'"false"'::jsonb));
    if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
      raise exception 'M064_STRING_FALSE_ACCEPTED: % / %',v_field,v_json;
    end if;
  end loop;
  for v_field in select unnest(array['profile','attitudes']) loop
    v_json:=public.m058_multisource_archive_candidate(
      '20000000-0000-4000-8000-000000000071','2026-02-01',
      repeat('d',64),jsonb_set(v_base,array[v_field,'version'],'"0"'::jsonb));
    if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
      raise exception 'M064_STRING_VERSION_ACCEPTED: % / %',v_field,v_json;
    end if;
  end loop;
  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('e',64),jsonb_set(v_base,'{journalEntryCount}','"0"'::jsonb));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M064_STRING_ACTIVITY_COUNT_ACCEPTED: %',v_json;end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('f',64),jsonb_set(v_base,'{reportType}','false'::jsonb));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M064_BAD_REPORT_TYPE_ACCEPTED: %',v_json;end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),jsonb_set(v_base,'{counselor}','"null"'::jsonb));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M064_STRING_NULL_COUNSELOR_ACCEPTED: %',v_json;end if;

  -- M-065: reject unexpected keys, non-text entries and unbounded warnings.
  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),v_base||'{"unrecognizedMetadata":"SHOULD_REJECT"}'::jsonb);
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M065_UNKNOWN_ROOT_METADATA_ACCEPTED: %',v_json;end if;

  for v_field in select unnest(array['profile','attitudes']) loop
    v_json:=public.m058_multisource_archive_candidate(
      '20000000-0000-4000-8000-000000000071','2026-02-01',
      repeat('a',64),jsonb_set(v_base,array[v_field,'unrecognized'],'"NO"'::jsonb));
    if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
      raise exception 'M065_EXTRA_NESTED_KEY_ACCEPTED: % / %',v_field,v_json;end if;
  end loop;

  -- M-073: object-valued counselor must exercise the nested JSONB subtraction.
  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),jsonb_set(v_base,'{counselor}',
      jsonb_build_object('id','50000000-0000-4000-8000-000000000071',
        'version',0,'unexpected',true)));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M073_EXTRA_COUNSELOR_KEY_ACCEPTED: %',v_json;end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),jsonb_set(v_base,'{warnings}','[{"untrusted":true}]'::jsonb));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M065_NON_STRING_WARNING_ACCEPTED: %',v_json;end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),jsonb_set(v_base,'{missing}','[42]'::jsonb));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M065_NON_STRING_MISSING_ACCEPTED: %',v_json;end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),jsonb_set(v_base,'{warnings}',
      jsonb_build_array(repeat('x',501))));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M065_OVERSIZED_WARNING_ACCEPTED: %',v_json;end if;

  v_json:=public.m058_multisource_archive_candidate(
    '20000000-0000-4000-8000-000000000071','2026-02-01',
    repeat('a',64),jsonb_set(v_base,'{missing}',to_jsonb(array_fill('m'::text,array[65]))));
  if v_json->>'code' IS DISTINCT FROM 'INVALID_SNAPSHOT' then
    raise exception 'M065_TOO_MANY_MISSING_ACCEPTED: %',v_json;end if;

  if exists(select 1 from public.student_report_draft_archives
    where snapshot_hash=repeat('a',64))
  then raise exception 'M058_INVALID_SMOKE_CREATED_ARCHIVE';end if;
end;
$smoke$;
reset role;
rollback;
