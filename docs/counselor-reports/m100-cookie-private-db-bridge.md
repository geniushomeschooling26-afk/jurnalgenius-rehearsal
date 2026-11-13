# M-100 — Integrasi nyata cookie staf M-098 dengan transaksi privat M-099 (Docker-only)

**4 November 2026 · status: belum diuji pada Docker pemilik.** Tidak ada route aktif, migrasi sekolah, perubahan hak pengguna asli, atau perubahan PDF/Excel. PR #3 wajib tetap Draft dan tidak boleh di-merge/deploy.

## Bukti awal dan alasan tahap ini

Log pengguna membuktikan checkout tepat `50f57504e7cef25f86813a34540eb2a177bb0527` menjalankan **79/79 QA offline PASS** dan **55/55 HTTP Docker/PostgREST PASS**, termasuk **M-099 3/3 PASS**. Total 134 kasus teruji pada data sintetis. M-099 sudah membuktikan pemilik fungsi di skema privat bukan superuser, snapshot minimal dibuat oleh database, insert/reuse dan actor audit atomik, serta rollback audit dan penolakan setelah revoke.

Namun M-098 baru diuji dengan transaksi **mock**. M-100 menghubungkan modul server-side M-098 yang asli ke transaksi database M-099 melalui **PostgREST Docker yang sungguhan**, tanpa membuat endpoint HTTP aktif. Ini membuktikan satu rangkaian request lengkap—tetapi masih terbatas pada skema privat dan sesi fiktif.

## Implementasi

`tests/fixtures/m100-cookie-to-private-db-bridge.sql` menambahkan pada database Docker **sesudah M-099** dua sesi admin sintetis dengan digest `SHA-256` dari cookie opaque server, menggunakan prefix tepat `jurnalgenius:staff-session:v1:`. Tidak ada password, OIDC, atau cookie staf sungguhan; token tetap dan hash hanya fixtures. Fungsi resolver `m099_archive_pilot.m100_resolve_session` dibuat dengan `SET LOCAL ROLE m099_pilot_owner` dan `SECURITY DEFINER` non-superuser; wrapper `public.m100_pilot_resolve_session` memakai `SECURITY INVOKER` dan hanya diberi `EXECUTE` bagi `service_role`. Verifikasi katalog memaksa pemilik resolver itu tetap `m099_pilot_owner`. Skema privat M-099 dengan kebijakan RLS fiktif tidak diubah.

`tests/m100-cookie-private-db-bridge-postgrest.test.mjs` menjalankan **modul M-098 asli**, bukan menyalin fungsinya ke tes. Runner menyalin sumber `server/api/_lib` ke container Node terisolasi dan menempatkan package `type=module`. Test harness memanggil `executeDormantStaffArchivePost` dengan `enabled:true` **hanya dalam tes**, cookie `__Host-jg_staff_session`, Origin yang tepat dan CSRF dihitung oleh helper M-047. Penyelesaian `store.resolve()` menggunakan RPC PostgREST privat M-100. Pemanggilan `transactionalArchive()` menggunakan fungsi M-099 `public.m099_pilot_archive` yang kembali memeriksa hak sesi/siswa dan membuat arsip+audit di transaksi database.

**Empat tes HTTP baru** dirancang membuktikan:

1. Cookie admin dengan digest tepat membuat satu arsip draf internal dan audit aktor pada sumber privat untuk Juni 2027; request baru yang identik dari sumber menggunakan arsip yang sama tetapi mencatat audit lain. Data sumber dan hash berasal dari DB.
2. Origin asing, CSRF yang salah, `snapshot` atau `actorId` yang ditambahkan dalam body ditolak oleh guard server **sebelum ada transaksi**.
3. Siswa B yang tidak ada dalam scope admin lolos preflight sesi tetapi ditolak oleh transaksi database, tanpa arsip/audit B.
4. Sesi cookie admin kedua dicabut **setelah** validasi staf dari database tetapi **sebelum pemanggilan transaksi arsip**. M-099 harus memeriksa ulang statusnya dan menolak arsip; resolver juga mengembalikan null setelah dicabut. Resolver anonim harus ditolak.

`tests/m100-cookie-private-db-bridge-contract.test.mjs` menambah tiga tes offline tentang kesesuaian token dan digest M-047, modul guard sesungguhnya, urutan fixture, PostgREST privat, serta isolasi Docker dan semua release gate yang masih false. Runner memverifikasi jumlah arsip publik sintetis tetap **13** (karena M-100 hanya mengarsipkan di skema privat).

## Pengujian yang dijalankan pemilik

Dari Windows PowerShell dan branch bersih `feat/counselor-report-foundation`:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target sebelum verifikasi: 82/82 tes offline** (79 + 3 M-100) dan **59/59 HTTP Docker** (55 + 4 M-100). Dua angka itu belum berstatus PASS. Pesan akhir yang diharapkan:

    M-100 PASS: real cookie and CSRF guard invoke private DB-owned archive; revoked session is denied inside transaction.

## Batas yang sengaja belum diatasi

M-100 **bukan** integrasi siap Production. Peran `service_role` dan JWT hanya untuk simulator internal, cookie/session fixed, `staffId` hanya ada di tabel privat, dan modul guard masih tidak dipanggil oleh route sebenarnya. M-099 bukan arsip laporan lengkap: tidak membaca jurnal, profil akademik, sikap, konselor, guru atau mapel; tidak mengoordinasikan 10 jalur penulis M-095; tidak memecahkan perbedaan byte hash kanonik Node/PostgreSQL M-085; dan belum ada evaluasi hak minimum RLS terhadap skema sekolah asli. Tidak boleh menganggap tes ini menyelesaikan 14 gerbang M-090 maupun 10 permukaan M-095.

**Tidak ada** verifikasi konselor wajib baru: status `submitted` tetap otomatis masuk **DRAF INTERNAL** laporan orang tua. Format Excel/PDF yang telah disetujui tetap tidak berubah. Setiap perubahan endpoint aktif atau Supabase sekolah memerlukan review keamanan dan persetujuan eksplisit.
