# M-047 — Fondasi sesi individual staf yang dapat dicabut

**26 Oktober 2026 — PR #3 DRAFT, branch `feat/counselor-report-foundation`.**

## Hasil

M-047 menyiapkan sesi individu **tanpa mengaktifkan login staf** pada aplikasi. Semua pengujian database memakai staf fiktif dan PostgreSQL/PostgREST sementara di GitHub Actions. **Tidak ada migrasi Supabase staging/Production atau perubahan desain blanko PDF/Excel.**

### Komponen

- `server/api/_lib/staffOidcTokenExchange.js` diperkuat dengan bukti keberhasilan OIDC M-046 yang diberi brand WeakSet, agar objek berisi `staffId` dan `role` hasil rekayasa browser **tidak** bisa digunakan menerbitkan sesi. Bukti hanya dapat digunakan **sekali**.
- `server/api/_lib/staffIndividualSession.js` menerbitkan bearer 256-bit acak; hanya cookie `__Host-jg_staff_session` yang memuat token mentah. Cookie wajib `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=3600`, tanpa `Domain`. Database hanya menerima SHA-256 token dengan domain pemisah `jurnalgenius:staff-session:v1`.
- `resolveStaffSession()` mengambil cookie yang bentuknya tepat dan tidak duplikat, menghitung hash, lalu **selalu** meminta database memastikan sesi belum kedaluwarsa/dicabut serta staf masih aktif dan memiliki role yang diminta. Sesi admin lama **tidak** dianggap sesi staf individual dan tidak ada fallback otomatis.
- `revokeStaffSession()` mencabut token di server sebelum menganggap logout berhasil dan menyediakan cookie kosong `Max-Age=0`. Kegagalan database **bukan** logout sukses; route masa depan tetap harus menghapus cookie browser pada respons error dan mencatat kebutuhan pencabutan server-side.
- `server/api/_lib/staffSessionStore.js` menggunakan RPC server-only dengan hasil yang divalidasi ketat. Semua error database/jaringan gagal tertutup.
- `tests/fixtures/m047-staff-sessions.sql` (**fixture CI, bukan migrasi Supabase**) membuat sesi pada PostgreSQL sementara dan menambahkan *authorization epoch* staf. Perubahan `role` **atau** `active` menambah epoch secara monoton. Sesi lama membandingkan epoch yang tersimpan dengan epoch terkini sehingga tidak hidup kembali setelah peran dikembalikan atau staf dinonaktifkan lalu diaktifkan.
- Database hanya memberi izin tabel/RPC kepada `service_role`, dengan RLS aktif dan tanpa akses `anon`/`authenticated`. Sesi tidak menyimpan nama wali, data siswa, raw cookie, ID token atau access token. SQL memeriksa status staf aktif pada saat penerbitan **dan setiap validasi sesi**.
- `m047_revoke_all_staff_sessions` tersedia **hanya sebagai operasi server yang belum dihubungkan dengan endpoint HTTP**. Pemakaian nyata nanti harus mensyaratkan otorisasi staf admin yang mengelola akun; jangan menerima `staff_id` arbitrer dari browser.

### Pengujian sintetis

`tests/staff-individual-session.test.mjs`: token OIDC bertanda tangan valid, penerbitan satu kali, cookie host-only, hash DB tanpa bearer, pengikatan peran, penonaktifan, role berubah lalu kembali, logout, cookie duplikat/palsu, serta jaringan database gagal.

`tests/m047-staff-session-smoke.sql`: grant/RLS, pencocokan staf aktif, larangan penerbitan bagi staf nonaktif, penolakan collision, expiry PostgreSQL, revoke, revoke-all, perubahan peran dan *authorization epoch* serta penonaktifan/aktivasi ulang. Data manipulasi tes di-ROLLBACK.

`tests/postgrest-staff-session.test.mjs`: tes HTTP ke PostgREST yang benar-benar berjalan pada runner sementara, termasuk pembatasan role browser, sesi admin dan auditor terpisah, 10 pencabutan paralel dengan tepat 1 berhasil, revoke-all yang tidak mengganggu staf lain, dan penolakan ketika DB tidak tersedia.

Regresi M-001–M-046, PDF/Excel, report joins, serta M-045 tetap berjalan di `.github/workflows/counselor-security.yml`.

## Batasan yang wajib diselesaikan sebelum aktivasi

1. **Belum ada login individual di UI atau route**. Langkah berikut harus memilih penyedia OIDC, mendaftarkan client/redirect, mengaktifkan MFA, menyiapkan callback HTTP yang benar-benar aman, dan merilis direktori staf setelah persetujuan pengelola.
2. Skema `m047_*` di sini adalah **prototipe dalam database CI**, bukan rancangan migrasi siap produksi. Migrasi perlu review terpisah, schema privat, proses rollout/rollback, retensi dan cleanup sesi kedaluwarsa, serta rahasia servis yang aman.
3. Saat aplikasi benar-benar menggunakan `resolveStaffSession`, setiap route wajib menerapkan CSRF/origin check, pembatasan HTTP method, rate limiting, verifikasi role serta hak objek data. **Sesi terverifikasi bukan izin otomatis untuk menerbitkan rapor.**
4. Pencabutan berlaku pada validasi berikutnya setelah transaksi DB commit. Permintaan yang sudah lolos validasi tepat sebelum pencabutan mungkin masih memproses; operasi sensitif harus mengecek otorisasi di dalam transaksi DB untuk kontrol yang lebih ketat.
5. Perlu pembatasan sesi konkuren sesuai kebijakan sekolah, rotasi saat privilege berubah, perlindungan hijacking, logout semua perangkat yang berotorisasi, dan QA browser nyata (termasuk tab berbeda, cookie prefix, sesi habis dan penyedia OIDC gagal).
6. Audit perubahan akademik **belum disimpan secara atomik dengan data laporan**, walaupun prototipe append-only tersedia dari M-042. Jangan mengirim laporan kepada orang tua atau menggabungkan PR Draft sampai syarat persetujuan akademik selesai.

**Status rilis:** PR #3 tetap DRAFT, tanpa perubahan Supabase staging/Production, tanpa akun staf nyata, tanpa merge ke main, tanpa deploy Production, tanpa menerbitkan rapor resmi, dan blanko laporan asli dipertahankan.
