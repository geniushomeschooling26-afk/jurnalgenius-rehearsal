-- Jurnal Genius — P25F Supabase Update + Async Google Sheet Mirror
-- Jalankan SETELAH P25D dan P25E berhasil.
-- Additive: create tetap memakai RPC P25D; file ini menambah update transactional
-- dan webhook UPDATE tanpa membuat loop saat status sync berubah.

begin;

alter table public.journals
  add column if not exists sheet_sync_revision integer not null default 0;

create or replace function public.update_journal_from_payload(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_teacher_id uuid;
  v_subject_id uuid;
  v_journal_id uuid;
  v_conflict_id uuid;
  v_student_id uuid;
  v_student jsonb;
  v_seen_student_ids uuid[] := array[]::uuid[];
  v_status text;
  v_score numeric(5,2);
  v_date date;
  v_student_count integer := 0;
  v_original_key text;
  v_new_key text;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_PAYLOAD', 'message', 'Payload jurnal tidak valid.'
    ));
  end if;

  v_original_key := nullif(btrim(payload->>'originalSessionKey'), '');
  v_new_key := nullif(btrim(payload->>'sessionKey'), '');

  if v_original_key is null or v_new_key is null
     or nullif(btrim(payload->>'kakakPengajar'), '') is null
     or nullif(btrim(payload->>'mataPelajaran'), '') is null
     or nullif(btrim(payload->>'tanggal'), '') is null
     or nullif(btrim(payload->>'materiPelajaran'), '') is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data jurnal belum lengkap.'
    ));
  end if;

  if coalesce(jsonb_typeof(payload->'siswa'), '') <> 'array'
     or jsonb_array_length(payload->'siswa') = 0 then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data siswa jurnal belum lengkap.'
    ));
  end if;

  begin
    v_date := (payload->>'tanggal')::date;
  exception when others then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_DATE', 'message', 'Tanggal jurnal tidak valid.'
    ));
  end;

  select id into v_teacher_id
  from public.teachers
  where name = btrim(payload->>'kakakPengajar') and is_active = true
  limit 1;

  if v_teacher_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'TEACHER_NOT_FOUND', 'message', 'Akun pengajar tidak ditemukan di master data.'
    ));
  end if;

  select id into v_subject_id
  from public.subjects
  where name = btrim(payload->>'mataPelajaran') and is_active = true
  limit 1;

  if v_subject_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'SUBJECT_NOT_FOUND', 'message', 'Mata pelajaran tidak ditemukan di master data.'
    ));
  end if;

  select id into v_journal_id
  from public.journals
  where session_key = v_original_key
  for update;

  if v_journal_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'JOURNAL_NOT_FOUND', 'message', 'Jurnal belum tersedia di Supabase.'
    ));
  end if;

  select id into v_conflict_id
  from public.journals
  where session_key = v_new_key and id <> v_journal_id
  limit 1;

  if v_conflict_id is not null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'DUPLICATE_SESSION', 'message', 'Jurnal sesi tujuan sudah tersimpan.'
    ));
  end if;

  -- Validasi semua siswa sebelum mengganti child rows.
  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
      and is_active = true
    limit 1;

    if v_student_id is null then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'STUDENT_NOT_FOUND',
        'message', 'Siswa tidak ditemukan di master data.',
        'details', jsonb_build_object(
          'code', v_student->>'id',
          'category', v_student->>'kategori',
          'name', v_student->>'nama'
        )
      ));
    end if;

    if v_student_id = any(v_seen_student_ids) then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'DUPLICATE_STUDENT', 'message', 'Siswa yang sama muncul lebih dari sekali pada jurnal.'
      ));
    end if;
    v_seen_student_ids := array_append(v_seen_student_ids, v_student_id);

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    if v_status not in ('Hadir', 'Sakit', 'Izin', 'Alpa') then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'INVALID_ATTENDANCE', 'message', 'Status absensi siswa tidak valid.'
      ));
    end if;

    if v_status = 'Hadir' then
      if nullif(btrim(v_student->>'catatanAkademis'), '') is null
         or nullif(btrim(v_student->>'catatanSikap'), '') is null then
        return jsonb_build_object('success', false, 'error', jsonb_build_object(
          'code', 'REQUIRED_NOTES_MISSING', 'message', 'Catatan Akademis dan Catatan Sikap wajib untuk siswa Hadir.'
        ));
      end if;

      if nullif(btrim(v_student->>'nilai'), '') is not null then
        begin
          v_score := (v_student->>'nilai')::numeric;
        exception when others then
          return jsonb_build_object('success', false, 'error', jsonb_build_object(
            'code', 'INVALID_SCORE', 'message', 'Nilai siswa tidak valid.'
          ));
        end;
        if v_score < 0 or v_score > 100 then
          return jsonb_build_object('success', false, 'error', jsonb_build_object(
            'code', 'INVALID_SCORE', 'message', 'Nilai siswa harus berada pada rentang 0–100.'
          ));
        end if;
      end if;
    end if;
  end loop;

  update public.journals
  set session_key = v_new_key,
      teacher_id = v_teacher_id,
      subject_id = v_subject_id,
      journal_date = v_date,
      material = btrim(payload->>'materiPelajaran'),
      sheet_sync_status = 'pending',
      sheet_synced_at = null,
      sheet_sync_error = null,
      sheet_sync_revision = sheet_sync_revision + 1,
      updated_at = now()
  where id = v_journal_id;

  delete from public.journal_students
  where journal_id = v_journal_id;

  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
      and is_active = true
    limit 1;

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    v_score := null;
    if v_status = 'Hadir' and nullif(btrim(v_student->>'nilai'), '') is not null then
      v_score := (v_student->>'nilai')::numeric;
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
      now(),
      now()
    );
    v_student_count := v_student_count + 1;
  end loop;

  return jsonb_build_object(
    'success', true,
    'data', jsonb_build_object(
      'journalId', v_journal_id,
      'sessionKey', v_new_key,
      'originalSessionKey', v_original_key,
      'studentCount', v_student_count,
      'sheetSyncStatus', 'pending'
    )
  );
end;
$$;

revoke all on function public.update_journal_from_payload(jsonb) from public;
revoke all on function public.update_journal_from_payload(jsonb) from anon;
revoke all on function public.update_journal_from_payload(jsonb) from authenticated;
grant execute on function public.update_journal_from_payload(jsonb) to service_role;

-- Ganti trigger P25E dengan trigger INSERT + UPDATE revision.
create or replace function public.sync_new_journal_to_sheet()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, vault, net
as $$
declare
  webhook_secret text;
begin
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

drop trigger if exists journal_sheet_mirror on public.journals;
drop trigger if exists journal_sheet_mirror_insert on public.journals;
drop trigger if exists journal_sheet_mirror_update on public.journals;

create trigger journal_sheet_mirror_insert
after insert on public.journals
for each row
execute function public.sync_new_journal_to_sheet();

create trigger journal_sheet_mirror_update
after update of sheet_sync_revision on public.journals
for each row
execute function public.sync_new_journal_to_sheet();

commit;

-- Verifikasi: harus menghasilkan 2 row trigger.
select trigger_name, event_manipulation, event_object_table
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in ('journal_sheet_mirror_insert', 'journal_sheet_mirror_update')
order by trigger_name;
