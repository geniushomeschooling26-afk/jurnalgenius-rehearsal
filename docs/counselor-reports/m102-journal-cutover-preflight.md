# M-102 — Preflight pengamanan penulisan jurnal (SOURCE-ONLY; belum cutover)

**5 November 2026 (koreksi preflight).** M-101 telah dikonfirmasi pengguna pada commit `55a82af2d96cec507074368fd339c41c2f16d2d1`: **86/86 QA offline** dari pengujian sebelumnya dan **64/64 HTTP Docker PASS** (5/5 M-101, 59/59 sebelumnya). Tidak ada bukti baru bahwa API sekolah, Supabase Production, atau jalur jurnal sudah diamankan.

## Temuan yang menghalangi cutover jurnal

1. `server/api/journals.js` masih memanggil `create_journal_from_payload` untuk create dan `update_journal_from_payload` untuk replace; **tidak ada perubahan route pada M-102**.
2. Inventory M-061 menunjuk ke `supabase/migrations/20260810000200_create_journal_rpc.sql` dan file tersebut **ada pada branch ini**. Pengecekan awal melalui konektor GitHub sempat mengembalikan 404, sehingga asumsi `createMigrationFound:false` pada preflight pertama salah. RPC create memakai `SECURITY DEFINER`, memberi `EXECUTE` kepada `service_role`, dan menulis `journals` serta `journal_students` tanpa gate transaksi M-059. Tes sumber M-102 sekarang memeriksa keberadaan dan isi create RPC yang benar.
3. Migrasi **create dan update** ada. Pada saat M-102 pertama diperiksa, keduanya belum dipasang runner HTTP. **Sejak M-103**, kedua migrasi dimuat secara terpisah **sesudah M-101** pada Docker disposable; pemasangan ini hanya untuk mendemonstrasikan baseline akses lama, **bukan** cutover keamanan. Kedua RPC masih `SECURITY DEFINER`, memberikan `EXECUTE` ke `service_role`, dan belum mengunci anggota jurnal melalui M-059 atau master epoch M-082. Bahkan setelah DML tabel dicabut, RPC lama dapat menjadi bypass bila tetap executable.
4. Skema `journals` dan `journal_students` mengizinkan DML langsung oleh `service_role`. Bukti Docker M-101 hanya mencabut DML tabel **profil akademik** dan **sikap bulanan**, bukan jurnal.
5. Pergantian anggota atau tanggal jurnal memengaruhi gabungan siswa lama+baru dan bulan lama+baru. Mengunci hanya siswa yang tersisa atau hanya bulan baru memungkinkan pembacaan laporan melewatkan perubahan.

## Urutan implementasi kandidat Docker-only berikutnya

- Sumber create RPC sudah direkonsiliasi dan kedua migrasi kini dipasang **setelah** tes M-101 untuk baseline M-103. Tetap periksa output HTTP lengkap M-103, jangan menyamakan pemasangan SQL atau PASS inspeksi sumber dengan bukti bahwa cutover sudah aman.
- Terapkan deny langsung `INSERT/UPDATE/DELETE` untuk `journals` dan `journal_students` **hanya di Docker disposable**; cabut jalur `EXECUTE` RPC lawas di lingkungan uji setelah kontrol baseline yang membutuhkan RPC selesai. Uji HTTP penolakan, jangan simpulkan dari teks SQL saja.
- Protokol lock transaksi harus konsisten: master epoch, mutex identitas jurnal (termasuk session key untuk create), pembacaan old membership sesudah mutex, himpunan unik UUID `old ∪ new` yang diurutkan, gate setiap siswa, ulangi validasi setelah gate, lalu tulis source + revisi gate + audit aktor atomik.
- Untuk replace, ikat revisi/CAS jurnal, tangkap `old_date` dan `new_date` serta semua anggota terhapus. Bentrokan session key, stale CAS dan audit `23505` harus rollback parent, child rows, semua revisi gate dan audit.
- Otorisasi harus memeriksa sesi/role/epoch dan `manage` **setiap** siswa terdampak dalam transaksi. Revoked session dan user tanpa scope harus gagal tertutup.
- Buktikan concurrency: penulis A tertahan oleh pembaca gate A, anggota yang dihapus tetap terkunci, penggantian tanggal lintas bulan tidak lolos, sedangkan penulis siswa tak terkait tetap berjalan. Uji pembuatan jurnal paralel dengan session key sama untuk mencegah phantom.
- Gunakan non-superuser least-privilege owner untuk kandidat produksi; fungsi `SECURITY DEFINER` superuser test tidak dapat dipromosikan. Endpoint aktif, cookie staf riil, dan audit keamanan perlu tinjauan independen.

Fixture `tests/fixtures/m102-journal-cutover-preflight.json` dan lima tes `tests/m102-journal-cutover-preflight.test.mjs` adalah **pemeriksaan sumber**, bukan pengujian HTTP penulisan jurnal. Pemilik telah melaporkan **91/91 PASS** pada M-102. Setelah penambahan M-103, satu pemeriksaan sumber M-102 sempat gagal (**93/94 total offline**) karena kontrak masih mengharapkan kedua migrasi belum dipasang. Kontrak kini mengharuskan urutan aman M-101 → migrasi jurnal create/replace → HTTP M-103. HTTP Docker M-077–M-101 tetap **64/64 PASS** pada log berikutnya, sedangkan M-103 awal **0/5** karena label guru sintetis yang telah diubah M-082, bukan karena cutover jurnal. Target pengujian ulang adalah **94/94 offline dan 69/69 HTTP**, keduanya belum terkonfirmasi.

**Production tetap BLOCKED.** Semua 10 `surfaceGates` M-095 masih belum disetujui dan seluruh 14 `releaseGates` M-090 masih false. PR #3 tetap Draft; tidak boleh merge, deploy, mengeksekusi migrasi pada database sekolah atau mengubah rancangan laporan PDF/Excel. Laporan konselor berstatus `submitted` tetap masuk DRAF INTERNAL orang tua tanpa verifikasi wajib baru.
