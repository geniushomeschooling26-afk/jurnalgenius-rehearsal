-- M-088: CI-ONLY preview metadata policy consistency experiment.
-- NEVER DEPLOY. Mirrors studentMonthlyPreview.js missing/warnings rules.
-- Validates metadata consistency with supplied fields; the M-058 dependency
-- still uses global SHARE table locks and accepts caller-supplied snapshot.
begin;

create function public.m088_expected_metadata(p_snapshot jsonb)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_missing jsonb:='[]'::jsonb;
  v_warnings jsonb;
  v_profile jsonb;
  v_attitudes jsonb;
begin
  if p_snapshot is null or pg_catalog.jsonb_typeof(p_snapshot) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_snapshot->'profile') is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_snapshot->'attitudes') is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_snapshot->'activities') is distinct from 'array'
    or not(p_snapshot ? 'counselor')
    or p_snapshot->'activityTruncated' not in ('true'::jsonb,'false'::jsonb)
  then
    return pg_catalog.jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');
  end if;
  v_profile:=p_snapshot->'profile';
  v_attitudes:=p_snapshot->'attitudes';

  if coalesce(v_profile->>'nis','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('NIS belum diisi');end if;
  if coalesce(v_profile->>'className','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Kelas belum diisi');end if;
  if coalesce(v_profile->>'guardianName','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Nama orang tua/wali belum diisi');end if;
  if coalesce(v_profile->>'program','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Program akademik belum diisi');end if;
  if coalesce(v_profile->>'birthDate','')=''
    or coalesce(v_profile->>'birthPlace','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Tempat/tanggal lahir belum lengkap');end if;
  if coalesce(v_profile->>'guardianPhone','')=''
    or coalesce(v_profile->>'guardianAddress','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Kontak/alamat wali belum lengkap');end if;
  if p_snapshot->'counselor' = 'null'::jsonb then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Belum ada laporan konselor yang dikirim');end if;
  if pg_catalog.jsonb_array_length(p_snapshot->'activities')=0 then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Belum ada catatan jurnal untuk siswa dan bulan ini');end if;
  if p_snapshot->'activityTruncated' = 'true'::jsonb then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Catatan jurnal melampaui batas pratinjau; data terpotong');end if;
  if coalesce(v_attitudes->>'kerajinan','')=''
    or coalesce(v_attitudes->>'kesopanan','')=''
    or coalesce(v_attitudes->>'kedisiplinan','')=''
    or coalesce(v_attitudes->>'tanggungJawab','')=''
    or coalesce(v_attitudes->>'toleransi','')=''
    or coalesce(v_attitudes->>'komunikasi','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Enam aspek sikap belum lengkap');end if;

  v_warnings:=pg_catalog.jsonb_build_array(
    'Pratinjau internal, BUKAN laporan final untuk orang tua.',
    'Kehadiran berikut dihitung per baris jurnal siswa, BUKAN jumlah sesi resmi; aturan kehadiran dalam sesi belum ditetapkan.',
    'Belum ada nomor sesi pada database jurnal. Skype/Independence juga tidak tercatat sebagai status absensi.',
    'Arti skala sikap A–D dan ketentuan tanda tangan belum disahkan. Nilai kosong tidak diisi otomatis.'
  );
  return pg_catalog.jsonb_build_object(
    'success',true,'missing',v_missing,'warnings',v_warnings
  );
end;
$fn$;

create function public.m088_archive_with_metadata_guard(
  p_student_id uuid,p_month date,p_snapshot jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_expected jsonb;
begin
  v_expected:=public.m088_expected_metadata(p_snapshot);
  if v_expected->>'success' is distinct from 'true' then return v_expected;end if;
  if p_snapshot->'missing' is distinct from v_expected->'missing'
    or p_snapshot->'warnings' is distinct from v_expected->'warnings'
  then return pg_catalog.jsonb_build_object('success',false,'code','METADATA_MISMATCH');end if;
  -- Underlying M-086 validates source content via legacy M-058 in same tx.
  -- This does NOT prevent direct calls to either M-058 or M-086.
  return public.m086_archive_with_db_digest(p_student_id,p_month,p_snapshot);
end;
$fn$;

revoke all on function public.m088_expected_metadata(jsonb)
  from public,anon,authenticated;
revoke all on function public.m088_archive_with_metadata_guard(uuid,date,jsonb)
  from public,anon,authenticated;
grant execute on function public.m088_expected_metadata(jsonb)
  to service_role;
grant execute on function public.m088_archive_with_metadata_guard(uuid,date,jsonb)
  to service_role;
commit;
