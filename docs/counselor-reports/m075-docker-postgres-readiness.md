# M-075 — PostgreSQL Docker startup readiness

**31 Oktober 2026**, Draft PR #3.

## Bukti dari pemilik repo

M-074 offline Node suite: **17/17 PASS** pada checkout commit 2af3ee7.

Menjalankan M-072 pada PostgreSQL 16 Docker menghasilkan:

    psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed:
        No such file or directory
    Create isolated extensions schema failed with exit code 2

Terjadi sebelum CREATE SCHEMA dan sebelum seluruh SQL smoke. Skrip M-072 lama memeriksa `pg_isready`, tetapi image PostgreSQL resmi menyalakan *temporary* server selama `initdb` dan mematikannya sebelum proses utama dimulai. Hasil cek kesiapan bisa muncul saat server temporary masih berjalan sehingga langkah selanjutnya tiba di sela pergantian proses.

## Perbaikan M-075

Skrip `scripts/m072-local-postgres-smoke.ps1` sekarang menunggu hingga:
1. Proses utama di PID 1 container adalah `postgres`, bukan shell entrypoint saat inisialisasi.
2. Kueri lokal `SELECT 1` berhasil lewat `docker exec ... psql -X -v ON_ERROR_STOP=1`.

Pemeriksaan dilakukan maksimal 90 iterasi dengan jeda 500 ms. Tidak ada port dibuka, container tetap `--network none`, tidak ada volume persist, dan blok `finally` tetap menghapus container. Satu tes statis M-075 mencegah regresi ke metode `pg_isready` yang prematur.

## Ulangi di PowerShell (working tree harus bersih)

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m072-local-postgres-smoke.ps1

Target Node terbaru: 18 tes. Hasil PostgreSQL M-074 belum lulus sampai owner menjalankan smoke dan mengirim log yang memuat pesan PASS. Saat startup masih gagal, periksa log output Docker; tidak perlu Factory Reset, reinstall Docker atau menghapus Docker volume lain.

Tidak menyentuh Supabase staging/Production, tidak merge atau deploy, blanko PDF/Excel tetap.
