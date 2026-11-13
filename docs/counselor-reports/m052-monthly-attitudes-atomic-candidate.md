# M-052 — Kandidat Transaksi Atomik Penilaian Sikap Bulanan

**27 Oktober 2026.** Branch `feat/counselor-report-foundation`; PR #3 tetap **Draft**.

## Ringkasan

M-052 memperluas kandidat M-051 dari **profil akademik** ke **penilaian sikap bulanan siswa**, menggunakan tabel aplikasi yang sebenarnya, `public.student_monthly_attitudes`, serta RPC eksisting `public.admin_save_monthly_attitudes`. Seluruh implementasi database baru M-052 **hanya berada di `tests/fixtures/` dan dipasang pada PostgreSQL/PostgREST sekali pakai dalam CI** menggunakan dua siswa dan staf fiktif. Ini bukan migrasi Supabase staging/Production, dan bukan perubahan endpoint aktif.

## Komponen

- `tests/fixtures/m052-scoped-real-attitudes-transaction.sql`: membuat tabel receipt uji M-052 dengan `request_id` unik, staf, siswa, bulan, `expected_version`, MAC payload, hasil versi, serta UUID baris penilaian. RLS aktif, fungsi dan tabel tak tersedia untuk `anon`/`authenticated`; akses hanya untuk `service_role` di runner sementara.
- `m052_save_scoped_attitudes_candidate()`: menerapkan otorisasi individual M-047/M-049 dengan kunci baris pada sesi, identitas staf dan izin `manage` siswa. Mengunci sampai commit. Pengiriman ulang identik menunggu transaksi pertama dan mengembalikan `reused`; reuse request ID dengan aktor/siswa/bulan/versi/MAC berbeda ditolak. Penyimpanan baru memanggil **RPC penilaian sikap milik aplikasi**, sehingga peraturan isian A/B/C/D, kosong menjadi NULL, keunikan bulan dan pemeriksaan versi tetap berasal dari M-004.
- Event audit M-042 beraksi `academic_attitudes_save`, dengan `target_type='student_attitudes'` dan **`target_id` adalah UUID baris `student_monthly_attitudes.id`** untuk bulan tepat. Jika penulisan audit gagal, versi/isi penilaian dan receipt ikut rollback dalam transaksi PostgreSQL yang sama.
- `server/api/_lib/staffMonthlyAttitudesCandidate.js`: adapter server yang **belum diimpor endpoint aktif**. Mengharuskan PUT dan URL/query siswa dan bulan tepat, cookie sesi individual, `x-jg-request-id`, validasi eksisting `validateAttitudes()` dan `assertMonth()`. Membentuk fingerprint HMAC-SHA256 keyed dari siswa, bulan, versi, dan nilai ter-normalisasi. **Kunci HMAC tidak dikirim ke database, disimpan dalam response, atau dicatat pada log.** Kunci harus diberikan oleh aplikasi server dan sama pada semua instance; belum ada secret produksi/endpoint bootstrap yang diaktifkan.

## Bukti pengujian

- `tests/staff-m052-attitudes-candidate.test.mjs`: pemeriksaan bentuk payload RPC, HMAC, canonical month, query ganda/tidak cocok, role atau field injection, penilaian dan bulan invalid, respons malformed, database gagal serta isolasi handler aktif.
- `tests/m052-real-attitudes-smoke.sql`: menggunakan **tabel penilaian sikap sesungguhnya pada database sementara**, membuktikan RLS/RPC, write + UUID audit tepat, replay identik, konflik payload/bulan, stale version, penolakan Auditor dan siswa lain, serta rollback isi/versi/receipt bila audit gagal. Seluruh transaksi smoke dibatalkan dengan `ROLLBACK`.
- `tests/postgrest-m052-real-attitudes.test.mjs`: 12 permintaan identik paralel (tepat 1 create + 11 reused), enam CAS revisi yang bersaing (tepat 1 sukses), verifikasi Agustus dan September menghasilkan dua baris UUID terpisah, penolakan Auditor/siswa lain, permintaan anonim ditolak, dan pencabutan sesi menutup replay.
- `tests/m052-postgrest-persisted-verification.sql`: memeriksa tabel yang **sudah commit** pasca uji HTTP: tepat 3 receipt dan 3 event audit dari satu create Agustus, satu perubahan revisi Agustus, satu create September, target UUID tiap bulan benar, serta tidak ada baris atau audit dari upaya ilegal.
- `.github/workflows/counselor-security.yml`: mengeksekusi semua pemeriksaan M-052 **sebelum** M-050 yang mencabut grant siswa fiktif; regresi PDF/Excel, laporan konselor dan semua pengujian keamanan sebelumnya tetap dipertahankan.

## Peringatan sebelum aktivasi

M-052 adalah **kandidat server-side nonaktif**, bukan perlindungan otomatis pada route nyata. Endpoint `server/api/admin/student-attitudes.js` tetap seperti semula, dan database Supabase sekolah tidak pernah dipasangi tabel/RPC M-052. Penggunaan sungguhan masih memerlukan persetujuan sekolah atas hak Admin/Auditor dan akses siswa, IdP + MFA individual, validasi metode/Origin/CSRF/rate limiter M-048 di handler, audit dan pengendalian izin di dalam transaksi, strategi pembatasan `service_role`, hardening schema privat, monitoring transaksi, serta QA browser.

HMAC pada receipt hanya mengurangi kemungkinan pencocokan balik nilai sikap dari database yang bocor; key yang lemah atau bocor tetap berisiko. Tentukan key server yang dikelola aman, masa retensi, rotasi key, dan kebijakan pembersihan sebelum dipakai di lingkungan nyata. Tidak ada aktivasi akun staf asli, migrasi Supabase staging/Production, merge main, Production deployment, penerbitan rapor orang tua atau perubahan blanko PDF/Excel original.
