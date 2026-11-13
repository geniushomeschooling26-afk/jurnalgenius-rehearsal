# M-073 — PostgreSQL JSONB operator precedence regression

**31 Oktober 2026 · PR #3 tetap Draft.**

## Bukti eksekusi PostgreSQL asli

Pemilik repository menjalankan M-072 dengan Docker Desktop + PostgreSQL 16. Semua migrasi fixture dan pembuatan fungsi M-058 selesai, lalu negative SQL smoke gagal pada baris 160:

    ERROR: invalid input syntax for type json
    DETAIL: Token "profile" is invalid
    CONTEXT: PL/pgSQL function public.m058_multisource_archive_candidate line 43 at IF

Penyebab adalah prioritas operator SQL. Ekspresi tanpa tanda kurung p_snapshot->'profile' - array[...] dapat dipahami sebagai pengurangan array dari literal teks path 'profile'. Sintaks yang benar adalah (p_snapshot->'profile') - array[...]. Field attitudes dan counselor juga perlu perubahan serupa.

## Perubahan M-073

- Memperbaiki tiga akses JSONB bertingkat dalam tes/fixtures/m058-multisource-atomic-snapshot.sql.
- Memperbarui anchor pengujian kontrak M-070.
- Menambahkan assertion regresi pada pengujian Node M-058.
- Menambah negative smoke untuk counselor object yang memiliki key asing.
- Tidak ada migrasi Supabase baru atau perubahan endpoint Production.

## Cara mengulang di Windows (branch yang sama dan working tree bersih)

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    docker info --format '{{.OSType}}'
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m072-local-postgres-smoke.ps1

Semua pengujian tetap harus dijalankan dengan Docker container sementara tanpa jaringan. Keberhasilan PostgreSQL belum boleh diklaim sampai log PowerShell terbaru memperlihatkan M-072 PASS. Node offline dan PostgreSQL negative smoke tidak menggantikan PostgREST/RLS/concurrency tests.

PR #3 tetap Draft, tidak mengubah Supabase sekolah (staging maupun Production), dan tidak mengubah blanko PDF/Excel.
