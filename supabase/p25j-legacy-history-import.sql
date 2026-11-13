-- Jurnal Genius — P25J-A Legacy History Import
-- Tujuan: impor history Google Sheet ke Supabase TANPA menulis ulang ke Google Sheet.
-- Jalankan sebelum deploy endpoint /api/migrate-legacy-journals.

begin;

alter table public.journals
  add column if not exists data_origin text not null default 'app',
  add column if not exists legacy_imported_at timestamptz;

alter table public.journals
  drop constraint if exists journals_data_origin_check;

alter table public.journals
  add constraint journals_data_origin_check
  check (data_origin in ('app', 'legacy_sheet'));

create index if not exists idx_journals_data_origin
  on public.journals(data_origin);

-- Import lama tidak boleh memicu mirror INSERT karena row-nya sudah ada di Sheet.
-- UPDATE di masa depan tetap harus dimirror ketika jurnal legacy diedit dari aplikasi.
create or replace function public.sync_new_journal_to_sheet()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, vault, net
as $$
declare
  webhook_secret text;
begin
  if TG_OP = 'INSERT' and new.data_origin = 'legacy_sheet' then
    return new;
  end if;

  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets
  where name = 'jurnal_sync_secret'
  limit 1;

  if webhook_secret is null then
    raise warning 'jurnal_sync_secret tidak ditemukan';
    return new;
  end if;

  perform net.http_post(
    url := 'https://jurnalgenius.vercel.app/api/sync-journal-sheet',
    body := jsonb_build_object(
      'type', TG_OP,
      'table', 'journals',
      'schema', 'public',
      'record', to_jsonb(new),
      'old_record', case when TG_OP = 'UPDATE' then to_jsonb(old) else null end
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-jurnal-sync-secret', webhook_secret
    ),
    timeout_milliseconds := 30000
  );

  return new;
end;
$$;

create or replace function public.import_legacy_journal_from_payload(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_teacher_id uuid;
  v_subject_id uuid;
  v_journal_id uuid;
  v_student_id uuid;
  v_student jsonb;
  v_status text;
  v_score numeric(5,2);
  v_date date;
  v_created_at timestamptz;
  v_matches uuid[];
  v_student_count integer := 0;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_PAYLOAD', 'message', 'Payload legacy tidak valid.'
    ));
  end if;

  if nullif(btrim(payload->>'sessionKey'), '') is null
     or nullif(btrim(payload->>'kakakPengajar'), '') is null
     or nullif(btrim(payload->>'mataPelajaran'), '') is null
     or nullif(btrim(payload->>'tanggal'), '') is null
     or nullif(btrim(payload->>'materiPelajaran'), '') is null
     or coalesce(jsonb_typeof(payload->'siswa'), '') <> 'array'
     or jsonb_array_length(payload->'siswa') = 0 then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data legacy belum lengkap.'
    ));
  end if;

  select id into v_journal_id
  from public.journals
  where session_key = btrim(payload->>'sessionKey')
  limit 1;

  if v_journal_id is not null then
    return jsonb_build_object('success', true, 'data', jsonb_build_object(
      'journalId', v_journal_id,
      'sessionKey', btrim(payload->>'sessionKey'),
      'imported', false
    ));
  end if;

  begin
    v_date := (payload->>'tanggal')::date;
  exception when others then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_DATE', 'message', 'Tanggal legacy tidak valid.'
    ));
  end;

  begin
    v_created_at := nullif(btrim(payload->>'legacyTimestamp'), '')::timestamptz;
  exception when others then
    v_created_at := null;
  end;
  v_created_at := coalesce(v_created_at, v_date::timestamptz, now());

  select array_agg(id) into v_matches
  from public.teachers
  where lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) =
        lower(regexp_replace(btrim(payload->>'kakakPengajar'), '\s+', ' ', 'g'));
  if coalesce(array_length(v_matches, 1), 0) <> 1 then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'TEACHER_NOT_UNIQUE', 'message', 'Pengajar legacy tidak dapat dipetakan secara unik.'
    ));
  end if;
  v_teacher_id := v_matches[1];

  select array_agg(id) into v_matches
  from public.subjects
  where lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) =
        lower(regexp_replace(btrim(payload->>'mataPelajaran'), '\s+', ' ', 'g'));
  if coalesce(array_length(v_matches, 1), 0) <> 1 then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'SUBJECT_NOT_UNIQUE', 'message', 'Mata pelajaran legacy tidak dapat dipetakan secara unik.'
    ));
  end if;
  v_subject_id := v_matches[1];

  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select array_agg(id) into v_matches
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori');
    if coalesce(array_length(v_matches, 1), 0) <> 1 then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'STUDENT_NOT_UNIQUE',
        'message', 'Siswa legacy tidak dapat dipetakan secara unik.',
        'details', jsonb_build_object('name', v_student->>'nama')
      ));
    end if;
  end loop;

  insert into public.journals (
    session_key, teacher_id, subject_id, journal_date, material,
    sheet_sync_status, sheet_synced_at, sheet_sync_error,
    data_origin, legacy_imported_at, created_at, updated_at
  ) values (
    btrim(payload->>'sessionKey'), v_teacher_id, v_subject_id, v_date,
    btrim(payload->>'materiPelajaran'), 'synced', v_created_at, null,
    'legacy_sheet', now(), v_created_at, v_created_at
  )
  returning id into v_journal_id;

  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
    limit 1;

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    v_score := null;
    if v_status = 'Hadir' and nullif(btrim(v_student->>'nilai'), '') is not null then
      v_score := (replace(v_student->>'nilai', ',', '.'))::numeric;
    end if;

    insert into public.journal_students (
      journal_id, student_id, attendance, attendance_note, score,
      academic_note, attitude_note, created_at, updated_at
    ) values (
      v_journal_id,
      v_student_id,
      v_status,
      case when v_status = 'Hadir' then null else nullif(btrim(v_student->>'keterangan'), '') end,
      v_score,
      case when v_status = 'Hadir' then nullif(btrim(v_student->>'catatanAkademis'), '') else null end,
      case when v_status = 'Hadir' then nullif(btrim(v_student->>'catatanSikap'), '') else null end,
      v_created_at,
      v_created_at
    );
    v_student_count := v_student_count + 1;
  end loop;

  return jsonb_build_object('success', true, 'data', jsonb_build_object(
    'journalId', v_journal_id,
    'sessionKey', btrim(payload->>'sessionKey'),
    'studentCount', v_student_count,
    'imported', true
  ));
end;
$$;

revoke all on function public.import_legacy_journal_from_payload(jsonb) from public;
revoke all on function public.import_legacy_journal_from_payload(jsonb) from anon;
revoke all on function public.import_legacy_journal_from_payload(jsonb) from authenticated;
grant execute on function public.import_legacy_journal_from_payload(jsonb) to service_role;

commit;

select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'journals'
  and column_name in ('data_origin', 'legacy_imported_at')
order by column_name;
