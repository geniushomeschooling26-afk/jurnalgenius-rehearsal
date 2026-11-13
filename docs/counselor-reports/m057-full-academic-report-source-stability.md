# M-057 — Pemeriksaan Konsistensi Seluruh Sumber Laporan Sebelum Arsip Internal

**Tanggal:** 27 Oktober 2026. **Branch:** `feat/counselor-report-foundation`. **PR #3 tetap Draft.** Data sekolah sesungguhnya tidak disentuh.

## Latar belakang

M-056 menambahkan pembacaan ulang status/versi konselor sebelum arsip draf dibuat. Masih terdapat risiko **siswa, biodata akademik, nilai sikap, daftar materi KBM dan kehadiran** berubah ketika pratinjau sedang disusun menggunakan beberapa permintaan HTTP. Jika langsung diarsipkan, salinan yang sudah diketahui kedaluwarsa bisa tersimpan meskipun laporan konselor belum berubah.

## Implementasi pada branch pengembangan

1. `server/api/_lib/reportSourceStability.js` mengimplementasikan `assertPreviewSourcesUnchanged(before, after, studentId, month)`. Dua snapshot diverifikasi sebagai `internal_preview`, `finalized:false`, `issuable:false` dan harus berasal dari siswa serta bulan yang sama; `activityTruncated` wajib `false`. Data harus memiliki struktur daftar KBM, rekap kehadiran, jumlah KBM, kelengkapan serta peringatan yang tepat.
2. Membandingkan checksum kanonik setiap unsur: **identitas siswa, profil/biodata (termasuk data wali dan versi), enam aspek sikap (termasuk versi), daftar kegiatan/jurnal (materi, guru, mapel, nilai, kehadiran dan catatan), rekap kehadiran, jumlah baris, catatan konselor, ketidaklengkapan dan peringatan**. Perubahan apa pun menyebabkan `REPORT_SOURCE_CHANGED` HTTP **409**; sumber cacat/salah siswa/salah bulan menyebabkan **503**. Respons kesalahan hanya memuat jenis komponen, **bukan detail sensitif yang berubah**.
3. `server/api/_lib/studentReportDraftArchives.js`: setelah pratinjau pertama diambil, tetapi **sebelum** penyimpanan, layanan mengambil **pratinjau lengkap kedua kali** melalui fungsi pengumpulan data yang sudah ada dan membandingkan kedua snapshot. Setelah itu, pemeriksaan status konselor M-056 berjalan terakhir, baru checksum dan POST arsip immutable. Tidak ada perubahan pada endpoint unduh, bentuk laporan, tabel atau blanko.
4. Pemeriksaan ini bersifat **optimistic double-read detection** dan tidak mengunci semua sumber dalam satu transaksi. Perubahan yang terjadi setelah pembacaan kedua (termasuk setelah pemeriksaan ulang konselor) tetapi sebelum komit arsip **belum memiliki jaminan atomik**. Perubahan cepat yang menghasilkan checksum sama ketika diperiksa (ABA), dan snapshot campuran yang sama pada dua pembacaan terpisah, juga memerlukan desain sumber-versi atau transaksi khusus sebelum Production.
5. Pengambilan pratinjau dilakukan dua kali sehingga beban query dan durasi bisa mendekati **dua kali** alur baca pratinjau. Evaluasi beban jurnal banyak kegiatan, rate limiter dan timeout diperlukan sebelum mengaktifkan di Production; bila sumber berubah, pengguna diinstruksikan memuat ulang, bukan mengulangi terus tanpa batas.

## Pengujian

- `tests/m057-full-source-stability.test.mjs`: checksum kanonik tahan perubahan urutan key JSON, tetapi menolak perubahan biodata siswa, nama wali, versi profil, nilai sikap, materi, kehadiran, perubahan/jumlah jurnal, rekap kehadiran, konselor, ketidaklengkapan, identitas siswa/bulan dan bentuk respons cacat.
- `tests/m057-full-archive-roundtrip.test.mjs`: seluruh alur `createReportDraftArchive` menggunakan dua pembacaan sumber fiktif. Simulasi perubahan ketika pembacaan kedua berjalan memastikan **tidak ada satu pun POST arsip** untuk data yang berubah. Untuk sumber stabil, satu arsip dibuat; checksum sesuai snapshot tersimpan; isi PDF/Excel membawa versi snapshot yang sama.
- `tests/postgrest-m057-all-sources-race.test.mjs`: **PostgREST sesungguhnya tetapi PostgreSQL sekali pakai**. Menggunakan dua siswa fiktif fixture, profil akademik, nilai sikap, journal_students dan journals sungguhan. Memicu perubahan nama wali, nilai sikap, catatan, kehadiran, materi dan penambahan jurnal saat permintaan pembacaan kedua dimulai: **semua upaya arsip lama harus ditolak**. Pratinjau baru yang stabil disimpan sebagai arsip berbeda dan PDF/Excel menampilkan sumber terbaru. Semua snapshot lama dari uji sebelumnya tetap utuh, terjaga checksum dan masih DRAF INTERNAL.
- Regresi PDF/Excel, keamanan admin/konselor, perubahan konselor M-053–M-056, akses anon dan seluruh pengujian M-001–M-056 tetap berada dalam CI dua jalur.

## Risiko/gerbang sebelum penerbitan

- **M-057 bukan transaksi serializable bersama** untuk siswa, profil, nilai sikap, jurnal, konselor dan arsip. Tahap berikutnya memerlukan strategi satu transaksi yang melindungi perubahan/penambahan record termasuk sumber yang belum ada, snapshot yang divalidasi server/database, dan audit serta otorisasi siswa/role staf yang tepat.
- Keberadaan akun staf individual/MFA dan otorisasi per siswa untuk semua pembacaan/penulisan belum diaktifkan pada sistem sekolah. Kandidat M-051–M-054 dan M-056 tetap dibatasi CI sampai review keamanan dan SOP disetujui.
- Draf internal **bukan** penerbitan atau pengiriman kepada orang tua; verifikasi laporan konselor **tetap tidak diperlukan**, dan catatan `submitted` langsung ikut pratinjau sebagaimana keputusan M-053.
- **PR tetap Draft**; tidak ada migrasi atau penulisan ke Supabase staging/Production, merge main, deploy Production, aktivasi login staf asli, publikasi orang tua, ataupun desain ulang blanko PDF/Excel asli.
