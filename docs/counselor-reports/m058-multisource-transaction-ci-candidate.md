# M-058 — Prototipe Transaksi Atomik Lintas Sumber Akademik (CI Only)

**27 Oktober 2026.** Branch `feat/counselor-report-foundation`, PR #3 tetap **Draft**.

## Tujuan dan keputusan tetap

M-057 membandingkan dua pratinjau lengkap sebelum menyimpan arsip, tetapi tidak menutup race condition ketika sumber berubah **setelah** pembacaan terakhir dan **sebelum** komit INSERT. M-058 membuktikan pola pemeriksaan + penyimpanan dalam **satu transaksi SQL** atas tabel yang dipakai aplikasi: siswa, profil akademik/wali, nilai sikap bulanan, jurnal KBM, kehadiran dan catatan konselor. Hanya data fiktif di PostgreSQL/PostgREST sekali pakai. **Belum terhubung endpoint aktif.**

Alur M-053 tetap: laporan konselor berstatus **`submitted` langsung masuk draf internal laporan orang tua**, tanpa verifikasi Admin Akademik. Draf/koreksi tidak ikut. Belum ada penerbitan/pengiriman resmi kepada orang tua. Blanko PDF/Excel asli tidak diubah.

## Komponen

- `tests/fixtures/m058-multisource-atomic-snapshot.sql` membuat `public.m058_multisource_archive_candidate(uuid,date,text,jsonb)`, `SECURITY INVOKER`. **Ini fixture, bukan migrasi Supabase.**
- Input menuntut student ID/bulan valid, snapshot `internal_preview` dengan `finalized:false`, `issuable:false`, `activityTruncated:false`, array aktivitas dan rekap/keterangan yang sesuai, hash berformat SHA-256 dan batas ukuran.
- Dalam **satu transaksi** fungsi mengunci tabel sumber, lalu memeriksa identitas dan status siswa; versi serta seluruh kolom biodata/wali; enam skor dan versi sikap; ID, status, versi dan teks konselor yang sudah dikirim; serta **setiap baris hasil gabungan journals/journal_students/teachers/subjects** untuk siswa/bulan itu, termasuk tanggal, materi, mapel, guru, nilai, status hadir, catatan akademik dan perilaku. Multiset aktivitas dibandingkan sehingga urutan pengurutan UI tidak memicu false mismatch namun duplikasi tetap terdeteksi. Hitungan kehadiran serta total kegiatan juga diperiksa. Lebih dari 1000 kegiatan ditolak.
- Saat semua sumber cocok dan tetap terkunci, fungsi memasukkan snapshot ke tabel `student_report_draft_archives` yang ada. Pengiriman ulang dengan hash sama mengembalikan `reused` **hanya jika seluruh snapshot identik**. Hash sama dengan data berbeda ditolak. Fungsi hanya memberikan kode kesalahan generik, tanpa mengirim teks pribadi yang berubah.
- `anon` dan `authenticated` tidak berhak mengeksekusi kandidat; hanya `service_role` di database CI. **Tidak ada route aktual yang mengimpor/memanggil M-058**; alur aktif di branch masih memakai perlindungan double-read M-057 dan konselor preflight M-056.

## Mengapa penguncian CI ini tidak boleh ke Production

**Penting:** fixture menggunakan `LOCK TABLE ... IN SHARE MODE` pada **seluruh tabel sumber**. Ini melindungi perubahan, penghapusan dan **penambahan jurnal baru/phantom inserts** dalam tes, termasuk ketika belum ada baris profil/sikap/konselor. Namun lock bersifat **GLOBAL**, sehingga dapat memblokir kegiatan guru untuk siswa lain. Ini cocok sebagai bukti eksperimen dan **tidak dapat diterapkan sebagai strategi Production**.

Sebelum migrasi sekolah, diperlukan desain penguncian **per siswa dan bulan** yang dipatuhi semua jalur penulis (termasuk teacher journal create/update, perubahan profil, sikap, konselor, assignment dan guru/mapel), atau transaksi Serializable dengan retry yang dirancang serta dibuktikan, tanpa global table lock. Sesi individual/izin per siswa M-047/M-049, audit append-only M-042, validasi hash sumber tepercaya dan manajemen idempotensi harus diintegrasikan **dalam transaksi yang sama**. Kandidat sekarang masih menerima hash caller service-role, sehingga **tidak boleh digunakan sebagai RPC produksi**. Format metadata turunan (peringatan/kelengkapan), kebijakan terbit dan konsistensi akses lintas siswa tetap memerlukan review.

## Pengujian yang ditambahkan (rencana CI)

1. `tests/m058-atomic-snapshot-smoke.sql`: role privilege service-only, snapshot invalid, bulan bukan hari pertama dan tidak adanya arsip dari input cacat; seluruhnya `ROLLBACK`.
2. `tests/m058-multisource-candidate-isolation.test.mjs`: memastikan fungsi tidak diimpor endpoint aktif, explicit global-lock blocker terdokumentasi, dan tes CI memiliki cakupan seluruh tabel sumber.
3. `tests/postgrest-m058-multisource-atomic.test.mjs`: setup guru/mapel/siswa fiktif, profil/sikap, dua jurnal, laporan konselor. Enam permintaan arsip identik → satu create, lima reused; semua sumber divalidasi. Perubahan siswa, profil, skor sikap, catatan KBM, kehadiran, materi, dan penarikan serta pengiriman ulang konselor harus menolak snapshot kedaluwarsa; snapshot lama tetap utuh. PDF/Excel dari versi baru harus memuat materi dan konselor terbaru. Transaksi penambahan `journal_students` untuk jurnal baru ditahan saat COMMIT, kandidat harus menunggu lock lalu menolak snapshot lama. Akses anonim ditolak.
4. Seluruh pemeriksaan keamanan, arsip, PDF/Excel, build dan M-001–M-057 tetap ada di `.github/workflows/counselor-security.yml`.

## Status verifikasi per 27 Oktober 2026

**Implementasi tersimpan pada branch; tes database M-058 BELUM terverifikasi PASS.** Dua GitHub Actions dari commit awal M-058 berhenti hampir langsung, **tanpa runner dan tanpa satu step atau log pengujian**, dan retry ulang mengalami hal yang sama. Ini adalah **kendala eksekusi CI**, bukan bukti bahwa kode sudah lulus atau gagal. Jangan klaim M-058 PASS sampai job `security-and-regression` dan `database-constraints` benar-benar berjalan dan menguji commit terakhir. Setelah akses runner pulih, perlu mengatasi kegagalan tes apa pun yang ditemukan, kemudian memverifikasi Vercel Preview pada SHA persis.

**Batas tetap:** jangan merge main, deploy Production, menulis/migrasi Supabase staging/Production, mengaktifkan login staf individual asli, mengaktifkan koreksi M-054 bagi sekolah, menerbitkan laporan kepada orang tua atau mengubah desain blanko PDF/Excel asli.
