# M-107 — Pengamanan Transaksi Master Guru dan Mata Pelajaran (Docker-only)

**7 November 2026.** M-106 telah diverifikasi pemilik: **105/105 QA offline PASS**; baseline terakhir Docker hingga M-105 adalah **77/77 HTTP PASS**. M-107 belum dijalankan pada saat perubahan sumber disiapkan.

## Implementasi sintetis untuk diuji

- SQL hanya di `tests/fixtures/m107-scoped-master-writer-cutover.sql` dan dimuat **setelah** seluruh M-105 HTTP test. Tidak ada migrasi yang dapat dideploy, perubahan route aktif, data sekolah, atau rancangan PDF/Excel.
- Di Docker sementara, cabut `service_role` `INSERT/UPDATE/DELETE` pada `teachers` dan `subjects`, `UPDATE` pada `m082_master_epoch`, serta `EXECUTE` helper guru lama `m082_rename_teacher`; hak `SELECT` master tetap ada.
- RPC uji `m107_guarded_master_write` memeriksa sesi staf sintetis yang belum dicabut, masa berlaku, role dan auth epoch, **serta global master-grant eksplisit**. Grant global diperlukan karena satu label guru/mapel dapat merujuk siswa dari banyak cakupan. Kredensial dan otorisasi tersebut ditahan dengan `FOR SHARE` selama transaksi.
- Setelah otorisasi, writer melakukan `UPDATE` master epoch dengan CAS, lalu mengubah data master dan memasukkan audit unik dalam satu transaksi. Satu baris master epoch juga menserialisasi `POST/create` sebelum identitas baris baru ada. Pengamat M-082 dan penulis jurnal M-104 yang bekerja sama memakai epoch `FOR SHARE`.
- Audit mencatat actor ID, request ID, operasi, sumber, revisi epoch, **seluruh siswa dan bulan terdampak** berdasarkan jurnal; untuk guru juga mengambil referensi dari laporan konselor. Perubahan status aktif tetap mengubah epoch global sehingga pembaca kelayakan baru wajib bergabung dalam protokol.
- Pengujian HTTP: direct `POST/PATCH/DELETE` guru/mapel ditolak; helper lama tidak dapat digunakan; pemalsuan grant/audit ditolak; penulis berizin berhasil; auditor/sesi invalid ditolak; CAS stale, duplikasi kode, tabrakan audit, rollback epoch, fanout lintas siswa dan pemblokiran master writer oleh pembaca epoch.

## Batas bukti dan pekerjaan berikutnya

M-107 masih menggunakan **SECURITY DEFINER milik postgres untuk kontrol uji**, bukan owner minimal privilege. Master grant yang dibuat adalah tabel sintetis, **bukan integrasi sesi staf nyata**. Belum ada migrasi aman yang sesuai RLS dan kebijakan staf nyata, belum diuji seluruh race pencabutan grant global/role dalam transaksi master, dan seluruh snapshot/counselor/archive serta penulis lain belum memakai protokol yang sama pada endpoint aktif. Langkah berikutnya adalah audit least-privilege dan pengujian revokasi + fanout/phantom secara concurrency pada Docker, kemudian integrasi route terpisah dengan flag default mati.

Target setelah dijalankan pengguna: **109/109 QA offline** dan **83/83 HTTP Docker** (77 baseline + 6 M-107). Angka ini target, **bukan klaim PASS** hingga log lokal diverifikasi. Jika gagal, PR tidak boleh di-merge atau dirilis.

**Production tetap BLOCKED.** PR #3 tetap Draft, sepuluh M-095 writer gates dan empat belas M-090 release gates tetap false. Konselor `submitted` hanya masuk DRAF INTERNAL orang tua, tanpa tahap verifikasi admin baru.

## Koreksi pembaca epoch setelah QA pertama

QA pertama pada commit `8a922bea`: offline 109/109 PASS; HTTP M-077–M-105 77/77 PASS, M-107 5/6 PASS. Pembaca lama `m082_read_hold` sebagai `SECURITY INVOKER` bergantung pada `UPDATE` untuk menjalankan `SELECT ... FOR SHARE`, tetapi M-107 memang telah mencabut hak update langsung dari service role. Patch pengujian menambahkan `tests/fixtures/m107-epoch-reader-privilege-fix.sql` **hanya di Docker** setelah M-107 cutover: helper lama dicabut, fungsi pembaca sintetis berotorisasi staf+scope menggunakan lock epoch melalui test-only definer, dan pengujian memverifikasi snapshot lama bertahan selama master writer tertahan. Hak direct UPDATE tidak dipulihkan. Status patch belum lulus ulang sampai QA lokal selesai.
