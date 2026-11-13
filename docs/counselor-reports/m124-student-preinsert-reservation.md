# M-124 — Reservasi identitas siswa sebelum INSERT (Docker-only)

**8 November 2026 — M-124 PASS (Docker disposable, bukan rilis).** Pemilik menjalankan implementasi pada commit `c668d0b2a86a46fc01c47d8f7a4f9c3e7a337188`: QA offline **199/199 PASS** termasuk 4 kontrak M-124, Vite build **PASS (123 modul)**, M-124 PostgreSQL/PostgREST **6/6 PASS**, M-123 **5/5 PASS**, M-122 **5/5 PASS**; seluruh fase sebelumnya PASS dan cleanup Docker dilaporkan. Ini **bukan** persetujuan staging/Production.

## Masalah P0 yang diuji

`server/api/_lib/adminStudents.js` pada jalur aktif `createAdminStudent()` masih melakukan `assertNoDuplicate()` via GET sebelum membuat siswa via REST POST. Kedua operasi adalah **transaksi terpisah**, sehingga identitas `(code,category)` yang belum ada **tidak dikunci** terhadap pembuatan serentak. M-095 mengklasifikasikannya sebagai `student_master`, P0, dan mewajibkan bukti `reservation_for_absent_student`. Implementasi aktif dan grant Production **tetap belum diubah**.

## Proof yang hanya boleh dijalankan di Docker disposable

`tests/fixtures/m124-student-create-preinsert-reservation.sql` menjalankan pilot terbatas:

- Setelah M-097 mencabut seluruh direct `service_role` DML pada tabel `students`, menciptakan pemilik fungsi terisolasi `m124_student_owner` (**NOLOGIN, NOSUPERUSER, NOBYPASSRLS**) serta wrapper public `SECURITY INVOKER`; EXECUTE hanya untuk `service_role`.
- Menambahkan fixture grant admin global per **kategori calon siswa**, karena sebelum siswa dibuat belum ada UUID dan grant per-siswa. Staf, sesi, auth epoch dan izin kategori diperiksa dengan `FOR SHARE` **di transaksi yang sama**; desain grant ini hanya prototype, bukan pengesahan kebijakan sekolah.
- Mengambil lock PostgreSQL **`pg_advisory_xact_lock` berdasarkan pasangan (kategori, kode kanonis)** sebelum mengecek ketiadaan baris dan INSERT. Tidak mengunci seluruh tabel sumber. Indeks unik `(category,lower(code))` memberikan backstop untuk writer yang tidak kooperatif.
- Menambahkan gate M-059 baru dan jejak audit pemilik staf **dalam transaksi yang sama**. Benturan `request_id` harus merollback INSERT siswa serta gate, bukan meninggalkan siswa tanpa audit.
- Hak baca/tulis untuk private role menggunakan RLS terbatas; akses direct service_role POST/PATCH/DELETE tetap dicabut; tidak membuka akses ke arsip.
- Hanya menggunakan UUID dan sesi tes fiktif M-113 (cookie nomor 46/47); tidak mengaktifkan aplikasi, cutover login, Supabase sekolah atau migrasi sungguhan.

`tests/m124-student-preinsert-postgrest.test.mjs` memuat **6 tes HTTP Docker**: direct REST denial; input invalid dan izin kategori/sesi ditolak; dua INSERT kode sama saling menunggu sementara kode berbeda berjalan mandiri; kode sama kategori berbeda; konflik audit rollback; kompatibilitas M-121/M-123/M-122 dan jumlah arsip tetap 13. 
`tests/m124-student-preinsert-contract.test.mjs` memuat **4 tes offline** yang memastikan masalah aktif benar-benar masih ada, fixture least-privilege dan locking, urutan runner, seluruh gerbang rilis tertutup.

Runner `scripts/m077-local-postgrest-smoke.ps1` memasang M-124 **setelah M-123** dan **sebelum M-122** yang sengaja mencabut sesi/grant sintetis pada akhir run. SQL ini tidak ada di `supabase/migrations`.

## Perintah verifikasi PowerShell

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD

node --test tests/m124-student-preinsert-contract.test.mjs
npm run qa:offline
npm run build

# Docker Desktop Linux containers; jaringan test --internal, cleanup otomatis.
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```

**Hasil teramati:** M-124 4 tes kontrak PASS sebagai bagian dari **199/199 offline PASS** (0 fail/0 skip), Vite **PASS (123 modul)**, M-124 HTTP **6/6 PASS**, regresi M-123 dan M-122 **5/5 PASS** masing-masing. Dua pembuatan siswa dengan `(code,category)` identik tertahan dan hanya satu berhasil; kode lain tetap berjalan, kategori lain dapat menyimpan kode yang sama; benturan audit membatalkan INSERT siswa dan gate. SQL M-124 berhasil dipasang ke **PostgreSQL Docker sementara**, bukan Supabase sekolah. Runner mengonfirmasi commit `c668d0b2a86a46fc01c47d8f7a4f9c3e7a337188` dan melaporkan cleanup.

**Cakupan berikutnya (M-125 kandidat):** uji kontrak HTTP/Preview default-off untuk semua endpoint siswa aktif (create, update, status); M-124 membuktikan hanya writer CREATE test-only, belum membuat tiga jalur aplikasi itu aman di Production.

## Batas rilis

**Production tetap BLOCKED.** M-095 writer `0/10` disetujui (termasuk `student_master`), M-090 archive `0/14` disetujui. Tes ini **bukan** perubahan `server/api/_lib/adminStudents.js` atau jaminan bahwa semua penulisan siswa aktif sudah kooperatif. Perlindungan penuh butuh cutover semua jalur create/update/status dan izin DB, pengujian staf sungguhan dan scope kategori, penutupan bypass, review RLS/idempotensi, E2E staging yang diotorisasi dan persetujuan sekolah. Jangan deploy SQL test atau mengubah desain PDF/Excel. Laporan konselor submitted tetap masuk draf orang tua otomatis tanpa approval terpisah.
