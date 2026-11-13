# M-013 — Supabase staging baru (menunggu koneksi akun)

Tanggal: 2026-10-23.

## Target

- **Produksi yang aktif, JANGAN diubah:** `https://qsrkbfxhlhmwsekwcxkx.supabase.co`
- **Target pengujian baru yang diberikan pemilik:** `https://jbalmcdlclnipljkurpe.supabase.co`
- **Ref target staging:** `jbalmcdlclnipljkurpe`
- Ini hanya **penunjukan target**, bukan verifikasi bahwa target sudah kosong, terisolasi, berstatus aktif, atau dimiliki akun yang benar.

## Status akses

Koneksi Supabase ChatGPT yang aktif masih dapat mendaftarkan proyek dari **akun sebelumnya**. Pemanggilan `get_project`, `list_tables`, `list_migrations`, dan `list_branches` untuk `jbalmcdlclnipljkurpe` mengembalikan **permission denied**. Tidak ada SQL atau migrasi yang dijalankan terhadap proyek baru atau produksi.

**Persyaratan selanjutnya:** pemilik mengotorisasi ulang plugin Supabase menggunakan akun baru yang memiliki izin ke `jbalmcdlclnipljkurpe`. Jangan meminta atau mengirim `service_role` key, password, atau connection string lewat chat.

## Urutan setelah koneksi berhasil

1. `get_project` untuk memastikan ID target tepat dan status sehat, lalu `list_tables`, `list_migrations`, `list_branches` (metadata saja).
2. Pastikan proyek staging **tidak berisi data siswa nyata** dan terpisah dari proyek produksi.
3. Bandingkan versi dan skema dengan migration baseline Jurnal Genius, termasuk adanya tabel `teachers`, `students`, `subjects`, `journals`, dan `journal_students` yang diperlukan modul konselor.
4. Bila kosong, siapkan skema dasar melalui migrasi yang telah lulus CI **hanya setelah** validasi bahwa proyek itu memang untuk pengujian. Periksa perbedaan migrasi lokal dengan versi prod/staging; jangan asal menjalankan skrip yang menduplikasi tabel/trigger.
5. Jalankan migrasi laporan M-001 sampai M-009 pada staging dalam urutan file branch setelah persiapan baseline, dengan tidak menyalin data pribadi dari produksi.
6. Uji privilege/RLS, alur konselor → verifikasi admin → pratinjau, PDF ringkas dan Excel satu sheet, serta regresi Jurnal Harian/IFP.
7. Uji tampilan browser melalui deployment terisolasi dengan kredensial staging **di environment Vercel Preview saja**, bukan Vercel Production. Draf PR tetap tidak boleh digabung ke `main` sampai disetujui.

## Perintah smoke baca-saja setelah app staging terdeploy

```bash
JG_STAGING_BASE_URL="https://<host-preview-yang-sudah-diverifikasi>/" \
JG_STAGING_EXPECTED_HOST="<host-preview-yang-sudah-diverifikasi>" \
JG_PRODUCTION_HOST="<host-produksi-yang-sudah-diverifikasi>" \
node scripts/check-academic-staging.mjs
```

Script `check-academic-staging.mjs` memeriksa endpoint **aplikasi Vercel**, bukan endpoint Supabase langsung. Jangan mengisikan `jbalmcdlclnipljkurpe.supabase.co` sebagai base URL untuk script tersebut.

**Status saat ini:** terkendala izin akun baru. Tidak ada mutasi pada database mana pun; format report yang disepakati tetap dipertahankan.
