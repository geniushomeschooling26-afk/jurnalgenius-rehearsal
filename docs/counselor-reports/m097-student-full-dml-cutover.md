# M-097 — Menutup INSERT dan DELETE siswa langsung di Docker

**3 November 2026 · CI-only · belum diuji oleh pemilik.** PR #3 tetap Draft dan tidak boleh di-merge/deploy. M-097 tidak memasang migrasi Supabase sekolah, tidak mengubah API aktif, dan tidak mengubah PDF/Excel.

## Bukti yang sudah ada

Pada checkout SHA **`a2062992d069b84bb0bb6fac3a8f6335ce5c741e`**, pemilik melaporkan **64/64 QA offline PASS** dan **49/49 HTTP PostgREST PASS**. Empat tes HTTP M-096 berhasil: (1) `service_role` tidak lagi dapat `PATCH students` secara langsung setelah `REVOKE UPDATE` Docker; (2) penulis fiktif lewat `m096_guarded_student_rename` menunggu gate siswa empat detik, menyimpan nama dan revisi gate dengan audit aktor; (3) aktor tidak berizin ditolak; (4) tabrakan ID audit memicu `23505` dan rollback perubahan siswa serta revisi gate. Log runner mengonfirmasi SHA sama dan melaporkan cleanup container/network.

Keberhasilan itu **belum aman untuk Production**. M-096 hanya menutup `UPDATE` pada tabel siswa untuk `service_role`, sedangkan schema awal `20260810000100_core_schema.sql` semula juga memberi `INSERT` dan `DELETE`. M-095 masih mencatat **10 permukaan sumber/consumer** belum siap rilis, termasuk P1 guru/mapel. Semua 14 gate M-090 tetap `false`.

## Batas baru M-097

`tests/fixtures/m097-student-full-dml-privilege-cutover.sql` hanya digunakan pada PostgreSQL Docker sementara **setelah** seluruh M-077–M-096:

- M-096 sudah menghapus `UPDATE`. M-097 menambahkan `REVOKE INSERT, DELETE ON TABLE public.students FROM service_role`, tidak mengubah `SELECT`.
- Fixture memakai `has_table_privilege` untuk memeriksa hak efektif `INSERT`, `UPDATE`, `DELETE` semuanya `false` dan `SELECT` masih `true`. Jika tidak sesuai, pemasangan fixture langsung gagal; PostgREST tidak boleh memberikan kesan PASS palsu.
- M-097 tidak membuat RPC baru dan tidak menambah `SECURITY DEFINER`. Jalur **M-096 lama yang sudah diuji** dipakai sebagai kontrol bahwa writer terbatas dan terotorisasi tetap berfungsi setelah hak tulis langsung ditutup.

`tests/m097-student-full-dml-postgrest.test.mjs` menambah tiga tes HTTP:

1. `POST students` (UUID siswa baru fiktif), `PATCH students`, dan `DELETE students` langsung harus gagal dengan PostgreSQL privilege error `42501` melalui REST service JWT, sementara dua siswa existing masih dapat dibaca dan tidak berubah, dan siswa baru tidak tersimpan.
2. `m096_guarded_student_rename` dengan sesi Admin A fiktif yang sah tetap dapat memperbarui nama siswa A menjadi `M096_DML_ALLOWED`, menaikkan gate revision tepat satu kali, dan membuat satu audit baru dengan aktor/nama sebelum-sesudah yang tepat. Audit M-096 sebelumnya juga tetap tersedia.
3. ID audit yang sama sengaja digunakan kembali sehingga transaksi gagal `23505`, tanpa menyimpan nama/versi gate baru. Permintaan baca siswa anonim tetap ditolak.

`tests/m097-student-full-dml-contract.test.mjs` menambah tiga tes offline: membandingkan hak awal dengan penutupan `UPDATE` M-096 dan `INSERT/DELETE` M-097; memastikan kontrol REST negatif, RPC dan rollback; memeriksa eksekusi setelah M-096, jaringan Docker `--internal`, cleanup, dan seluruh gate Production yang tetap `false`.

Runner `scripts/m077-local-postgrest-smoke.ps1` mengeksekusi M-097 **paling akhir**. Jumlah arsip fiktif tetap **13** karena pengujian ini hanya mengubah identitas satu siswa dan audit sintetis, bukan membuat arsip.

## Cara memeriksa pada Windows

Dari branch `feat/counselor-report-foundation` dengan working tree bersih dan Docker Desktop Linux:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target belum terverifikasi: 67/67 tes offline** (64 sebelumnya + 3) dan **52/52 HTTP PostgREST** (49 sebelumnya + 3).

Pesan akhir yang diharapkan:

    M-097 PASS: direct student INSERT, UPDATE and DELETE denied; guarded writer and rollback still work.

## Bukan rekomendasi penerapan di sekolah

**M-097 tidak aman untuk Production.** Ia hanya membuktikan bahwa *satu tabel* yang dipakai oleh akun service JWT dalam jaringan Docker terisolasi dapat menolak DML langsung tanpa mematahkan satu RPC berizin. M-096 masih menggunakan `SECURITY DEFINER` milik superuser Docker, digest sesi fiktif dari body, dan audit sintetis; fungsi lain, pemilik database, peran lain, dan tabel-tabel sumber lain belum dibatasi. Tidak ada pembuktian penuh RLS, staff cookie, transaksi sistem sekolah, `INSERT` siswa baru melalui reservasi identitas yang benar, ataupun penghapusan data siswa nyata. Perlu rencana migrasi, opsi rollback, dan persetujuan eksplisit pemilik sebelum hak tabel sekolah disentuh.

Tetap pertahankan kebijakan konselor: `submitted` otomatis masuk laporan orang tua sebagai **DRAF INTERNAL** tanpa kewajiban persetujuan Admin Akademik; tidak otomatis menjadi laporan final.
