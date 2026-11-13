# M-072 — Local PostgreSQL 16 smoke tanpa GitHub Actions

**31 Oktober 2026.** Jurnal Genius; PR #3 tetap Draft. M-071 offline Node suite telah **16/16 PASS di Windows** pada commit 344a2a9, sementara GitHub Actions pada repository privat belum dapat menjalankan runner.

## Persiapan Windows

- Docker Desktop terpasang dan Linux engine running. Jika pipe dockerDesktopLinuxEngine tidak ditemukan, buka Docker Desktop melalui Windows Start. Di Settings > General pilih Use WSL 2 based engine (bila tersedia), lalu Apply.
- Git checkout branch feat/counselor-report-foundation dengan working tree bersih.
- Tidak perlu psql Windows, Docker Compose, Supabase credential, atau GitHub paket berbayar.
- Image postgres:16 mungkin harus diunduh pada penggunaan pertama (memerlukan internet dan ruang disk).

## Menjalankan dari PowerShell pada folder repository

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    docker info --format '{{.OSType}}'
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m072-local-postgres-smoke.ps1

Skrip menolak branch lain dan working tree yang belum bersih. Skrip menampilkan SHA yang diuji, membuat PostgreSQL 16 sementara di Docker dengan --network none, tanpa membuka port host. Hanya peran fiktif anon, authenticated, service_role yang dibuat. SQL migrasi minimum mengikuti urutan dalam job database-constraints CI, lalu fungsi kandidat M-058 dari tests/fixtures dan negative M-065 smoke dari tests/m058-atomic-snapshot-smoke.sql. Smoke dibungkus transaksi ROLLBACK. Program memastikan arsip tetap kosong dan menghapus container dalam blok finally, termasuk ketika SQL gagal.

Berbeda dari bind mount, skrip hanya memakai docker cp untuk menyalin SQL yang diperlukan. Tidak mengirim kode ke internet atau memasang volume pribadi; container tidak mempunyai jaringan. Mesin Docker boleh mengunduh image dari registry pada penggunaan pertama.

## Makna hasil PASS

LULUS membuktikan PostgreSQL benar-benar menerima skema test dan menjalankan skenario negatif M-065 untuk input tidak valid. Ini bukan tes transaksi positif dengan siswa fiktif, concurrency antar-pengguna, RLS lengkap, PostgREST, ataupun jaminan keamanan Production. Semua pengujian lanjutan tersebut tetap menunggu.

Tidak ada perubahan terhadap Supabase sekolah (staging/Production), tidak ada penerbitan laporan, merge PR, atau perubahan desain blanko PDF/Excel.

Jika Docker Desktop gagal hidup, jangan lakukan Factory Reset, Purge data, atau menghapus volume Docker lain. Laporkan error Docker info dan wsl --status terlebih dulu.

Dokumentasi Docker: https://docs.docker.com/desktop/features/wsl
