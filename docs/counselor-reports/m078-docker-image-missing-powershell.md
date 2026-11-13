# M-078 — Docker image belum ada harus diunduh, bukan dihentikan

**31 Oktober 2026.** Repo Jurnal Genius, branch feat/counselor-report-foundation, PR #3 Draft.

## Bukti pengguna dari Windows

- Perintah `npm run qa:offline`: **20/20 PASS** pada checkout `0b0cd40`.
- Saat menjalankan M-077, sebelum network/container dibuat, PowerShell berhenti pada `docker image inspect postgrest/postgrest:v12.2.8` dengan `No such image` dan `NativeCommandError`.
- Ini bukan kegagalan tes HTTP maupun PostgREST; image belum diunduh. Penanganan error PowerShell 5.1 menghentikan skrip sebelum cabang `docker pull`.

## Perbaikan

Skrip `scripts/m077-local-postgrest-smoke.ps1` menggunakan `docker image ls --quiet <image:tag>` untuk menguji apakah image lokal tersedia; hasil kosong berarti harus mengunduhnya dengan `docker pull`. Docker menyatakan `image ls` dengan argumen `repository:tag` adalah filter eksak dan tidak menghasilkan baris apabila belum terpasang. Setelah `docker pull`, kode exit tetap diverifikasi dan kesalahan sungguhan tetap dilempar.

Satu tes regresi Node M-078 menjaga pola yang aman di Windows dan memastikan Docker jaringan tetap --internal dan cleanup tetap ada.

Dokumentasi Docker: https://docs.docker.com/reference/cli/docker/image/ls/

## Jalankan lagi dari PowerShell

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

Target: **21 tes QA offline** dan **4 tes HTTP PostgREST**. Ini target yang belum diverifikasi pengguna setelah patch. Download image pertama perlu internet, namun container tes tetap di jaringan internal tanpa port host. Bila Docker gagal menarik image, laporkan pesan `docker pull`; jangan mengubah image tag tanpa pengecekan atau menghapus volume Docker lain.

Tidak ada operasi ke Supabase sekolah, merge/deploy, migrasi Production, atau perubahan desain laporan PDF/Excel.
