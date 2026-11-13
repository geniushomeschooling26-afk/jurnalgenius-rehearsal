# M-054 — Koreksi Mandiri Laporan Konselor Sesudah Dikirim (Kandidat CI)

**Tanggal:** 27 Oktober 2026. **Branch:** `feat/counselor-report-foundation`. **PR:** #3, tetap DRAFT.

## Keputusan alur sesudah M-053

Keputusan sekolah: setelah konselor menekan **Kirim Laporan**, status `submitted` **langsung muncul dalam pratinjau internal laporan orang tua**, tanpa verifikasi Admin Akademik. Namun pada sistem sebelumnya, `submitted` otomatis terkunci dan satu-satunya cara mengoreksi memerlukan Admin Akademik mengirim kembali laporan. Dengan penghapusan langkah approval admin, alur koreksi perlu dirancang sebagai tindakan **pemilik laporan sendiri**.

Alur kandidat:

1. Laporan `draft` disimpan konselor; **tidak ikut** dalam draf laporan orang tua.
2. Konselor menekan Kirim Laporan: status `submitted`, muncul dalam **pratinjau internal baru** untuk siswa/bulan yang sama.
3. Jika ada kesalahan, konselor yang memiliki laporan menekan **Tarik Kembali untuk Koreksi** (fitur ini **belum diaktifkan**). Fungsi kandidat memeriksa kepemilikan, akun konselor aktif, status `submitted`, dan `expectedVersion`, lalu mengubah status menjadi `draft` serta mencatat **peristiwa `reopened_for_correction`** dalam transaksi yang sama. Pratinjau internal **baru** tidak lagi menarik data yang sedang diperbaiki.
4. Konselor menyunting draf menggunakan alur `edit` yang **sudah ada**, kemudian menekan Kirim Laporan lagi dengan alur `submit` yang **sudah ada**. Setelah `submitted`, pratinjau internal baru kembali menampilkan isi terbaru **tanpa verifikasi admin**.
5. **Riwayat revisi dan arsip draf tersimpan tidak ditimpa.** Arsip laporan lama memakai immutable snapshots; menarik kembali catatan konselor tidak menarik kembali dokumen yang sudah pernah diunduh/diarsipkan. Sebelum membuka fitur ke sekolah, diperlukan SOP penggantian dokumen dan penanganan orang tua yang telah menerima laporan.

## Implementasi (tidak aktif)

- `tests/fixtures/m054-counselor-self-correction.sql` (**bukan migrasi Supabase**): hanya dipasang pada PostgreSQL runner CI lalu dibuang. Menambahkan peristiwa audit `reopened_for_correction` ke **constraint append-only events pada database CI**, membuat tabel receipt dengan `request_id` unik, RLS aktif dan tanpa isi sensitif catatan konselor, lalu RPC `m054_reopen_submitted_counselor_candidate` (`SECURITY INVOKER`, hanya `service_role`).
- RPC memeriksa akun konselor aktif dengan `FOR SHARE`; baris laporan yang **dimiliki konselor** dikunci dengan `FOR UPDATE`; kondisi status, nomor versi dan request ID dipastikan sebelum mutasi. Penarikan kembali, increment versi, receipt dan append-only audit event berlangsung **dalam satu transaksi**. Konflik versi, guru lain, status draf/verified, akun nonaktif, atau replay berbeda ditolak. Identical replay menghasilkan status `reused`, tanpa audit ganda.
- `server/api/_lib/counselorCorrectionCandidate.js`: adapter **dormant** yang menerima ID guru **hanya dari sesi backend yang telah diautentikasi**, ID laporan, versi yang diharapkan dan ID permintaan; validasi RPC/response fail-closed. **Tidak ada route aktif, tombol frontend, login atau data staf yang menggunakan RPC kandidat ini**. Mengaktifkannya sekarang akan salah karena Supabase sekolah belum dipasangi RPC tersebut.

## Bukti pengujian yang diwajibkan

- `tests/m054-counselor-self-correction-smoke.sql`: transaksi `ROLLBACK` pada SQL database sementara menguji pemilik, guru lain, versi stale, replay identik dan berubah, penarikan ke draf, edit lalu kirim ulang, event audit. Constraint uji sengaja menyebabkan audit gagal setelah UPDATE; hasil uji **harus rollback** status, versi dan receipt.
- `tests/m054-counselor-self-correction.test.mjs`: validasi ketat adapter, penolakan input palsu/DB offline, tidak ada route aktif yang mengimpor kandidat.
- `tests/postgrest-m054-counselor-correction.test.mjs`: HTTP nyata ke PostgREST lokal. Satu laporan buatan konselor dikirim dan langsung dapat ditarik oleh pratinjau; 10 permintaan koreksi ID sama menghasilkan tepat satu penarikan; draf menjadi tidak terlihat, lalu diedit dan dikirim ulang sehingga masuk kembali. Enam penarikan dengan versi sama tetapi ID berbeda menghasilkan satu pemenang. Pengujian anon dan pemilik lain tetap menolak.
- `tests/m054-postgrest-persisted-verification.sql`: memeriksa setelah HTTP selesai: versi akhir, status laporan, tepat dua event koreksi, dua receipts (1 dari 10 replay, 1 dari 6 CAS), dan tidak ada mutasi dari penolakan.

CI juga menjalankan seluruh tes keamanan dan format blanko PDF/Excel sebelumnya; M-054 tidak mengubah struktur tampilan laporan.

## Gerbang aktivasi

**Jangan aktifkan** sebelum migration review sekolah/backup, pengesahan SOP koreksi, pengelolaan sesi individual dan otorisasi konselor sah, audit permintaan dan kebijakan retensi, penanganan arsip lama, serta pengujian end-to-end browser. Aktivasi nantinya memerlukan migration terpisah untuk memperluas action CHECK pada `counselor_report_events`, endpoint aman (session + origin + anti-CSRF + rate limit), dan tombol UI dengan konfirmasi jelas. Jangan memberi klaim bahwa koreksi mandiri sudah tersedia pada aplikasi sekolah.

**Tidak dilakukan:** menulis Supabase staging/Production, mengubah skema sekolah asli, login staf asli, mengaktifkan route baru, merge `main`, Production deployment, mengirim laporan ke orang tua, atau mendesain ulang blanko PDF/Excel.

**Status laporan orang tua:** semua ekspor dan pratinjau masih **DRAF INTERNAL**, `finalized:false`, `issuable:false`. 
