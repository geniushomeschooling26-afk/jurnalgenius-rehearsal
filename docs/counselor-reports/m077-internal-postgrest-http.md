# M-077 — Pengujian HTTP PostgREST di Docker internal

31 Oktober 2026. Bukti sebelumnya: pemilik repository melaporkan M-072, M-074, dan M-076 PASS pada PostgreSQL 16 di commit 3374c24.

Tujuan: menjalankan tes HTTP sungguhan melalui PostgREST 12.2.8 tanpa membuka port Windows atau menyentuh Supabase sekolah. Skrip memuat data siswa/konselor fiktif, menyiapkan tiga container sementara PostgreSQL 16 + PostgREST + Node 24 dalam Docker bridge --internal, menguji JWT service_role, akses anonymous/authenticated/invalid ditolak pada catatan privat, hak akses RPC M-058, pembuatan laporan konselor draft dan submit langsung (tanpa verifikasi admin), serta audit event. Setelah itu, semua container dan network hanya milik M-077 dihapus.

Image diunduh bila belum tersedia sebelum jaringan internal dibuat. Tidak ada publish port, bind mount, Docker volume data, ataupun kredensial Supabase sekolah. Data HTTP memang tersimpan selama tes berjalan di PostgreSQL sementara (bukan satu transaksi ROLLBACK), lalu container dan datanya dihapus.

Perintah PowerShell dari branch feat/counselor-report-foundation dengan working tree bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

Target: 20 tes Node offline dan 4 tes HTTP PostgREST. Belum PASS sampai ada output Windows yang mengonfirmasi. Keamanan sesi staf aplikasi, hash SHA-256 tepercaya, concurrency, phantom insert dan desain tanpa global SHARE locks masih harus diuji sebelum siap Production. PR #3 tetap Draft, tidak ada merge/deploy, perubahan staging/Production atau redesain PDF/Excel.

Referensi: https://docs.docker.com/engine/network/drivers/bridge/ ; https://docs.postgrest.org/en/v12/references/configuration.html
