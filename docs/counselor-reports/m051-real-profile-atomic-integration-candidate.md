# M-051 — Kandidat transaksi profil akademik asli, nonaktif

**27 Oktober 2026. Branch:** `feat/counselor-report-foundation`. **PR #3 tetap Draft.**

## Ruang lingkup

M-049/M-050 membuktikan akses per siswa, idempotensi, konflik revisi, dan audit atomik menggunakan tabel catatan **sintetis**. M-051 memindahkan pola tersebut sebagai **kandidat terpisah** untuk **tabel `public.student_academic_profiles` dan fungsi penulisan `public.admin_save_student_academic_profile` yang memang sudah ada**, tetapi **hanya dijalankan pada PostgreSQL/PostgREST sementara di CI dengan siswa dan wali fiktif**.

**Bukan aktivasi pengguna:** Tidak ada perubahan pada handler `server/api/admin/student-profiles/[id].js`, autentikasi, UI, konfigurasi Supabase staging/Production, atau tabel sekolah yang sebenarnya. File SQL M-051 berada di `tests/fixtures/` dan **bukan** file migrasi.

## Implementasi

1. `tests/fixtures/m051-scoped-real-profile-transaction.sql` mendefinisikan `m051_save_scoped_profile_candidate` dengan `SECURITY INVOKER`. Fungsi memeriksa status/epoch sesi M-047, role `academic_admin`, dan grant `manage` siswa M-049 **di transaksi database yang sama** dengan perubahan profil; baris sesi, staf, serta grant dikunci sampai commit. Auditor, staf nonaktif, sesi dicabut, serta siswa yang tidak masuk cakupan ditolak.
2. Fungsi memanggil **fungsi tulis profil akademik lama** sebagai komponen internal sehingga batas kolom, tanggal, kewajiban key, serta mekanisme nomor versi yang sudah berlaku dipertahankan. Dengan cara ini tidak ada duplikasi validasi field atau perubahan algoritme penyimpanan profil.
3. Tabel receipt percobaan `m051_profile_write_receipts` memiliki ID permintaan unik, actor ID, student ID, `expected_version`, SHA-256 dari `jsonb::text` dan versi hasil. Tidak menyimpan ulang nama wali, alamat, tanggal lahir, atau nomor telepon dalam tabel receipt. Pengulangan persis sama bisa mengembalikan `reused`; pengulangan berbeda ditolak.
4. Jika versi saat ini berbeda dari `expectedVersion`, fungsi tulis lama menolak sehingga seluruh transaksi, termasuk receipt sementara, dibatalkan. Jika append-only event audit M-042 gagal, perubahan **profil asli di database sementara** dan receipt juga ikut dibatalkan; tidak ada write yang tidak diaudit.
5. `server/api/_lib/staffAcademicProfileCandidate.js` adalah adapter backend **belum terpasang ke handler aktif**, yang hanya menerima route PUT `/api/admin/student-profiles/:uuid`, menarik ID dari URL dan hash sesi dari cookie terverifikasi-format, serta memakai `validateProfile()` yang sama seperti handler saat ini. ID permintaan diperlukan dalam header `x-jg-request-id`. Adapter memeriksa bentuk respons dengan ketat dan tidak mengembalikan data wali.
6. **Wajib:** Saat migrasi nanti, setiap handler harus terlebih dahulu melewati gerbang M-048 (`Origin`, anti-CSRF, method, role, mandatory rate limiter) sebelum kandidat dipanggil. RPC tetap memverifikasi kembali peran dan kepemilikan **di dalam transaksi**, bukan percaya pada keputusan awal handler.

## Pengujian

- `tests/staff-m051-profile-candidate.test.mjs`: kesesuaian payload form lama, route-scope dan header, penolakan field palsu atau data kedaluwarsa, respons DB tidak tepercaya, kegagalan database, isolasi handler aktif.
- `tests/m051-profile-transaction-smoke.sql`: grant/RLS, penyimpanan profil tabel nyata (namun **semua nilai sintetis dan transaksi ROLLBACK**), duplikasi idempoten, perubahan isi memakai ID yang sama, konflik nomor versi, penolakan siswa lain, serta rollback profil dan receipt setelah audit gagal.
- `tests/postgrest-m051-real-profile.test.mjs`: menggunakan API PostgREST lokal ke PostgreSQL sementara; menguji sepuluh pengiriman paralel ID identik (hanya satu dibuat), enam edit versi lama yang bersaing (hanya satu berhasil), akses Auditor/siswa lain, dan replay setelah sesi dicabut.
- `.github/workflows/counselor-security.yml` menjalankan semua regresi laporan PDF/Excel dan uji keamanan lama serta M-051. Data M-051 sengaja dijalankan **sebelum** M-050, sehingga perubahan grant sintetis dari pengujian revokasi M-050 tidak mengganggu pembuktian profil.

## Keamanan dan gerbang aktivasi

- Kandidat ini adalah **pembuktian satu operasi profil saja**, belum menyelesaikan `student_monthly_attitudes`, verifikasi laporan konselor, pembuatan arsip draf, ekspor laporan, ataupun pembatasan daftar siswa di semua query.
- Prototipe memakai fungsi RPC `public` dan `service_role` untuk meniru sistem yang ada. Sebelum produksi, arsitektur wajib memisahkan perizinan fungsi/tabel dalam skema privat, membatasi caller service, menerapkan audit untuk grant/revocation, menguji role khusus dan kunci sesi secara nyata, serta menyetujui IdP/MFA dan proses admin.
- Fingerprint SHA-256 tanpa kunci atas profil yang berisi data pribadi **bukan perlindungan penuh** dari tebakan dictionary/serangan offline bila dapat diakses. Migrasi produksi perlu HMAC dari secret server dengan rotasi yang aman, kebijakan TTL/retensi, penghancuran catatan lama, dan review privasi/data.
- Dokumentasi ini bukan persetujuan publish rapor orang tua. Status arsip tetap DRAF INTERNAL dan blanko PDF/Excel asli tidak diubah.
- Sampai semua gerbang keamanan dan persetujuan sekolah selesai, **PR harus tetap Draft**; jangan merge ke main, deploy Production, menulis Supabase staging/Production, mengaktifkan login staf nyata, atau mengirim laporan kepada orang tua.
