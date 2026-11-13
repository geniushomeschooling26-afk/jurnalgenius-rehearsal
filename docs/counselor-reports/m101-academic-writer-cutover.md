# M-101 — Cutover akademik profil dan sikap bulanan (hanya Docker)

**4 November 2026. Status: 86/86 QA offline PASS; Docker awal M-101 4/5 PASS, belum PASS penuh di Docker.** Tidak aktif di sekolah. PR #3 tetap Draft. Tidak ada perubahan kode endpoint aktif, migrasi Supabase sekolah, login staf, ataupun desain laporan PDF/Excel.

## Mengapa M-101

Log pengguna pada SHA `e7116b02ba97b454ed870510933659a5babafc80` telah membuktikan **86/86 QA offline PASS**, **M-100 4/4 HTTP PASS** dan **M-101 4/5 HTTP PASS**. Kegagalan M-101 bukan hasil penolakan database: ada satu referensi variabel `anon` yang sudah dihapus tetapi masih dipakai di assertion terakhir tes rollback. Assertion `23505`, pengembalian versi profil, dan pengembalian revisi gate sebelum baris tersebut telah lulus. Variabel salah itu sekarang dihapus dalam patch, namun **uji ulang 64/64 HTTP masih menunggu log pemilik**. Total HTTP yang benar-benar sudah teruji pada SHA lama adalah **63/64 PASS**.

Dua jalur yang nyata-nyata aktif saat ini adalah `admin_save_student_academic_profile` dan `admin_save_monthly_attitudes` pada `supabase/migrations/20261022000400_academic_data_and_attitudes.sql`, dipakai lewat `server/api/_lib/adminAcademicData.js`. Keduanya memakai validasi dan CAS `expectedVersion`, tetapi belum mematuhi koordinasi penulis M-081, sesi staf per individu dalam transaksi, serta audit aktor yang atomik. Hak `service_role` untuk `INSERT` dan `UPDATE` langsung memberi bypass. M-101 menutup dua bypass itu **di simulasi Docker saja**, lalu menggunakan validasi CAS yang memang sudah dimiliki RPC lama melalui satu jalur transaksi baru yang dapat diuji.

## Implementasi CI-only

Fixture `tests/fixtures/m101-scoped-academic-writer-cutover.sql` dipasang **setelah seluruh tes M-100**, karena perubahan hak dapat mematahkan kontrol negatif tes lama.

- Cabut `service_role INSERT/UPDATE` langsung pada `public.student_academic_profiles` dan `public.student_monthly_attitudes`, tetap pertahankan `SELECT` untuk pemeriksaan. Fungsi lama `SECURITY INVOKER` juga akan kehilangan hak tulis saat dipanggil sebagai `service_role`.
- Tambahkan `public.m101_guarded_academic_write` untuk *dua* jenis operasi, `profile` dan `attitudes`, yang mengikat sesi admin A sintetis dari M-096, peran, epoch autentikasi dan `manage` siswa yang tepat. Ambil `FOR SHARE` sesi/staf/grant, kemudian lock shared master epoch M-082 dan per-student M-059 **sebelum pengecekan keberadaan baris**.
- Panggil RPC lama `admin_save_student_academic_profile` atau `admin_save_monthly_attitudes` hanya **di dalam fungsi penulis baru**, untuk memanfaatkan validasi field, bulan pertama, nilai A/B/C/D, serta create/update CAS yang sudah diuji. Kegagalan CAS tidak boleh mengubah revisi gate atau menambah audit.
- Setelah perubahan sumber berhasil, kenaikkan revisi gate dan catat `request_id` unik, pelaku, siswa, jenis sumber, versi dan bulan dalam `m101_academic_write_audits` di transaksi yang sama. Duplikasi ID audit akan gagal `23505` dan seluruh perubahan sumber/gate harus rollback.

**Peringatan keamanan:** fungsi ini `SECURITY DEFINER` milik superuser `postgres` Docker, sama seperti kontrol M-096. Itu **bukan** model hak minimum yang diizinkan untuk Production. Bukti M-099 tentang owner privat tidak otomatis berlaku pada tabel akademik sekolah. Untuk implementasi nyata, owner SQL harus berhak minimum, route memakai cookie staf individual dari M-098, direct RPC lama harus diaudit dan dicabut seluruhnya, seluruh writer harus ikut gate yang sama, dan perubahan hak disetujui secara eksplisit.

## Tes baru

`tests/m101-scoped-academic-writer-postgrest.test.mjs` berisi **5 tes HTTP**:
1. POST/PATCH langsung dan pemanggilan RPC lama untuk profil dan sikap ditolak dengan PostgreSQL `42501`; tidak ada data yang dibuat.
2. Profil sintetis siswa A dibuat pada versi 0, diperbarui pada versi 1, permintaan basi menghasilkan `VERSION_CONFLICT`, siswa B tanpa scope dan sesi lama ditolak; audit mencatat pelaku yang benar.
3. Sikap bulan November 2027 dibuat/diperbarui melalui CAS; nilai selain A/B/C/D, tanggal bukan hari pertama, dan versi basi gagal tanpa mengubah data.
4. Konflik ID audit menghasilkan `23505` dan membatalkan perubahan profil serta revisi gate.
5. Penulis sikap terotorisasi menunggu holder gate siswa M-080, tidak melewati kunci.

`tests/m101-scoped-academic-writer-contract.test.mjs` menambahkan **4 tes offline**, termasuk pencocokan dengan SQL dan endpoint yang benar-benar ada, batas privilege, urutan kunci, tes HTTP, serta jaminan gate M-095 dan M-090 tidak berubah.

Runner `scripts/m077-local-postgrest-smoke.ps1` menjalankan M-101 paling akhir. Tidak boleh menyentuh sumber di lingkungan selain Docker internal disposable; jumlah arsip laporan publik sintetis tidak diubah.

## Jalankan setelah checkout bersih

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target setelah patch:** 86/86 QA offline (sebelumnya sudah PASS pada SHA lama) dan 64/64 HTTP (sebelumnya 63/64). Hanya tes rollback M-101 sebelumnya berakhir `ReferenceError: anon is not defined`; kode SQL tidak diubah. Catat SHA, ringkasan PASS/FAIL, dan pesan tes bila ada. Tanpa bukti ulang, target 64/64 tidak boleh dicatat sebagai PASS.

## Batas Production

Semua **10 permukaan sumber M-095** masih `productionApproved:false` dan **14 gate rilis M-090** masih `false`. Tes Docker tidak boleh mengubah status keduanya. M-101 tidak mengkoordinasikan jurnal atau master guru/mapel, belum memakai snapshot lengkap terbitan database, belum memecahkan perbedaan hash Node/PostgreSQL, dan belum menjalankan API sekolah dengan identitas staf asli.

Perilaku konselor tetap: status `submitted` otomatis tampil dalam **DRAF INTERNAL** laporan orang tua tanpa verifikasi wajib Admin Akademik. Template dan tampilan PDF/Excel tetap dipertahankan.
