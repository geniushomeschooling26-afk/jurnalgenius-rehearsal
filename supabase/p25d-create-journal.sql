-- Jurnal Genius — P25D Supabase Journal Create
-- Jalankan SETELAH P25A, P25B, dan P25C.
-- Additive migration: tidak mengubah flow GAS/Google Sheet yang sedang live.

begin;

-- Keterangan absensi Sakit/Izin/Alpa belum tercakup pada P25A.
alter table public.journal_students
  add column if not exists attendance_note text;

-- Payload frontend memakai kombinasi code + category untuk menunjuk siswa.
-- UUID tetap menjadi primary key database; constraint ini hanya memastikan
-- kombinasi resolver tersebut tidak ambigu.
create unique index if not exists uq_students_code_category
  on public.students(code, category);

create or replace function public.create_journal_from_payload(payload jsonb)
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
  v_seen_student_ids uuid[] := array[]::uuid[];
  v_status text;
  v_score numeric(5,2);
  v_date date;
  v_student_count integer := 0;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_PAYLOAD', 'message', 'Payload jurnal tidak valid.'
    ));
  end if;

  if nullif(btrim(payload->>'sessionKey'), '') is null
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

  -- Validasi semua siswa SEBELUM insert journal agar error master data
  -- tidak meninggalkan parent journal tanpa child rows.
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

  insert into public.journals (
    session_key, teacher_id, subject_id, journal_date, material,
    sheet_sync_status, created_at, updated_at
  ) values (
    btrim(payload->>'sessionKey'), v_teacher_id, v_subject_id, v_date,
    btrim(payload->>'materiPelajaran'), 'pending', now(), now()
  )
  on conflict (session_key) do nothing
  returning id into v_journal_id;

  if v_journal_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'DUPLICATE_SESSION', 'message', 'Jurnal sesi ini sudah tersimpan.'
    ));
  end if;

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
      'sessionKey', btrim(payload->>'sessionKey'),
      'studentCount', v_student_count,
      'sheetSyncStatus', 'pending'
    )
  );
exception when others then
  raise;
end;
$$;

revoke all on function public.create_journal_from_payload(jsonb) from public;
revoke all on function public.create_journal_from_payload(jsonb) from anon;
revoke all on function public.create_journal_from_payload(jsonb) from authenticated;
grant execute on function public.create_journal_from_payload(jsonb) to service_role;

commit;
