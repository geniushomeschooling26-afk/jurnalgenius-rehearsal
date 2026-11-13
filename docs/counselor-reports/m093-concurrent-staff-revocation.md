# M-093 — Pencabutan sesi/izin siswa bersamaan dengan arsip (CI-only)

**3 November 2026 · status: disiapkan; belum diuji ulang dalam Docker.** Tidak boleh dipakai sebagai migrasi Supabase sekolah. PR #3 tetap Draft.

## Bukti tahap sebelumnya

Pengguna telah menyampaikan hasil pengujian `2b58c92a0c59160fe7e9637f6a9389507c0056f2`: **50/50 tes offline PASS**, **39/39 HTTP PostgREST PASS**, termasuk empat tes M-092. M-092 membuktikan otorisasi staf `academic_admin` terhadap siswa A, dua audit transaksi untuk arsip Juli, penolakan auditor/scope salah/sesi dicabut, penolakan snapshot Oktober yang tidak sesuai konselor, serta rollback arsip Desember saat ID audit bertabrakan. Semua bukti berasal dari **PostgreSQL Docker fiktif**, bukan database sekolah.

## Tujuan M-093

M-092 telah menambahkan `SELECT ... FOR SHARE OF t,s,g` pada sesi staf (`t`), identitas staf dan versi otorisasinya (`s`), dan izin siswa yang tepat (`g`). M-093 membuktikan *concurrency*, yaitu pencabutan izin yang bersaing tidak diam-diam bisa mengubah tiga baris tersebut di tengah transaksi arsip.

`tests/fixtures/m093-concurrent-staff-revocation.sql` membuat **dua sesi baru fiktif** bagi Admin A, dengan digest `c` dan `d` masing-masing diulang 64 karakter. Ini tidak menghidupkan kembali sesi `a` yang sudah dicabut M-092. Fixture membuat `m093_hold_then_archive` yang pada satu transaksi: memverifikasi sesi aktif, staf `academic_admin` dengan `auth_epoch` cocok, izin `manage` untuk siswa A; mengunci ketiga baris dengan `FOR SHARE`; menahan transaksi uji sampai empat detik; lalu memanggil M-092 yang memasukkan arsip dan audit dalam transaksi yang sama. Fungsi pembaca khusus `m093_scoped_reader_active` hanya mengamati kunci `RowShareLock` pada dua tabel autentikasi di `pg_locks`.

**Perhatian:** seperti M-092, fungsi adalah `SECURITY DEFINER` milik superuser pada Docker, dan digest sesi dikirim dalam payload HTTP **hanya untuk tes**. Ini tidak aman sebagai desain login/izin Production, bukan model server terverifikasi yang sudah bisa diterapkan.

## Tiga pengujian HTTP

`tests/m093-concurrent-staff-revocation-postgrest.test.mjs` memeriksa:

1. Pembuatan arsip **Maret 2026** dimulai dengan sesi `c` dan berhasil memperoleh kunci. Saat transaksi masih aktif, permintaan untuk mencabut sesi `c` dikirim. Pencabutan harus **tertahan** hingga arsip dan satu audit commit. Setelah pencabutan berhasil, sesi yang sama ditolak untuk permintaan baru.
2. Pembuatan arsip **Januari 2026** dimulai dengan sesi `d` dan izin `manage` yang sama. Saat kunci masih ditahan, permintaan REST `DELETE` terhadap izin siswa A dikirim. Penghapusan harus **tertahan** sampai arsip dan satu audit commit. Permintaan baru sesudah penghapusan harus ditolak sebagai `STAFF_SCOPE_DENIED`.
3. Durasi penahanan yang tidak sah dan pemanggil anonim tidak boleh menjalankan RPC berhak tinggi. Tidak ada audit untuk input yang ditolak.

Skenario Juli/Agustus/Oktober/Desember M-092 tetap dipertahankan. M-093 berjalan **setelah** M-092 sebab pencabutan sesi dan penghapusan izin akan merusak prasyarat M-092 bila dijalankan lebih awal. Total arsip fiktif setelah M-093 diharapkan **12**: sepuluh arsip M-092, tambah Januari dan Maret masing-masing satu. Audit untuk kedua arsip baru harus tercatat; permintaan setelah pencabutan tidak boleh menambah arsip.

Runner `scripts/m077-local-postgrest-smoke.ps1` tetap membuat bridge `--internal`, tidak memublikasikan port host atau volume persisten, dan membersihkan container/network di `finally`. Semua nama, digest, dan siswa hanya fiktif.

## Menguji pada Windows

Dari checkout bersih `feat/counselor-report-foundation` dengan Docker Desktop Linux containers aktif:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target belum terverifikasi:** **53 tes offline** (50 sebelumnya + 3 baru) dan **42 tes HTTP** (39 sebelumnya + 3 baru). Pesan akhir pada keberhasilan:

    M-093 PASS: in-flight archive retains locked staff scope; session and scope revocations block then deny later writes.

## Batas dan tindak lanjut

Kunci `FOR SHARE` mengoordinasikan update/delete hanya bila sistem menghormati transaksi dan hak yang benar. Pengujian ini belum membuktikan seluruh penulis sumber jurnal dan master mengikuti gate, belum mengganti global SHARE TABLE locks M-058, dan belum menutup akses sistem yang memiliki `service_role` tanpa identitas staf terikat cookie. Mekanisme digest Node/PostgreSQL juga masih berbeda. Belum ada pembuktian race rollback, deadlock, timeout ketahanan, status izin saat transaksi dimulai dan kemudian kedaluwarsa, atau pemilik fungsi Production dengan RLS yang sudah diaudit.

Semua **14 release gate M-090 tetap false**. PR #3 **tidak boleh merge/deploy**. Tidak ada perubahan di database sekolah, login staf aktif, desain PDF/Excel, atau kebijakan konselor `submitted` yang otomatis ikut DRAF INTERNAL orang tua tanpa verifikasi akademik wajib.
