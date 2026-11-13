# M-056 — Konsistensi Kirim/Koreksi Konselor → Pratinjau → Arsip → PDF/Excel

**27 Oktober 2026.** Branch `feat/counselor-report-foundation`; PR #3 tetap DRAFT. Keputusan M-053 tetap berlaku: **laporan konselor langsung masuk draf laporan orang tua saat `submitted`**, tanpa persetujuan Admin Akademik. M-054 koreksi mandiri masih kandidat nonaktif. Semua file ekspor tetap **DRAF INTERNAL - TIDAK UNTUK ORANG TUA**.

## Masalah dan perubahan nyata pada branch

Pratinjau `getMonthlyStudentPreview` mengambil aktivitas, profil, sikap dan konselor lewat beberapa permintaan. Pembuatan arsip berikutnya adalah permintaan HTTP terpisah. Konselor dapat menarik/mengirim ulang laporannya di antara pembacaan pratinjau dan penyimpanan arsip sehingga versi laporan konselor yang tersimpan sudah tidak sesuai.

1. `server/api/_lib/counselorArchivePreflight.js`: **pemeriksaan ulang sebelum POST arsip aktif pada branch**. Mengambil **hanya** ID, status, versi, siswa dan bulan dari laporan konselor; tidak menyalin ulang deskripsi atau data wali. Bila pratinjau memuat versi 2, tetapi sumber saat ini `draft` versi 3, `submitted` versi 5, hilang, atau bukan siswa/bulan tersebut, penyimpanan arsip **ditolak 409** dengan instruksi memuat ulang. Bila pratinjau tidak memuat catatan, tetapi laporan sekarang sudah `submitted`, penyimpanan juga ditolak. Saat sumber masih draf/koreksi dan snapshot tidak memuat catatan konselor, arsip internal tetap boleh dibuat sesuai keputusan M-053. Kesalahan database, lebih dari satu baris, versi tak valid, dan respons palsu **ditolak 503**.
2. `server/api/_lib/studentReportDraftArchives.js`: memanggil preflight **segera sebelum hash dan insert**. Semua verifikasi kelengkapan, checksum, scope dan idempotensi M-001–M-055 dipertahankan. **Tidak mengubah snapshot lama** atau tabel Supabase.
3. Ada **batas race yang masih tersisa**: satu pembacaan ulang dan INSERT berada di dua permintaan HTTP berbeda; perubahan sumber pada selang kecil itu masih mungkin. Ini bukan operasi atomik. Implementasi M-056 secara sengaja **tidak mengklaim telah menghilangkan seluruh race condition pada endpoint aktif**.

## Kandidat transaksi atomik CI (belum aktif di sekolah)

`tests/fixtures/m056-atomic-archive-candidate.sql` membuat fungsi `m056_archive_consistent_candidate` khusus **PostgreSQL sementara di GitHub Actions**, **bukan migrasi database sekolah**.

- Menuntut adanya baris sumber laporan konselor. Jika tidak ada sama sekali, fungsi **menolak**, sebab tidak ada baris yang dapat dikunci; jalur tanpa laporan memerlukan koordinasi penguncian saat pembuatan laporan juga agar benar-benar atomik.
- Mengunci baris laporan konselor dengan `FOR SHARE` sampai transaksi selesai. Memeriksa ID, status, versi, siswa, bulan, **isi deskripsi dan tindak lanjut konselor** persis sesuai snapshot. Bila sedang `draft` atau `revision_requested`, hanya snapshot tanpa catatan konselor yang boleh disimpan.
- Menulis tabel arsip immutable yang sudah ada **dalam transaksi sama dengan penguncian sumber**. Pengiriman ulang identik mendapat `reused` setelah memeriksa kesamaan seluruh snapshot; tidak melakukan UPDATE arsip lama. Laporan yang berubah sesaat sebelum penyimpanan ditolak tanpa menciptakan arsip.
- Hanya dapat dieksekusi `service_role` pada PostgreSQL CI sementara; akses anonim dan `authenticated` ditolak.
- RPC kandidat **belum dihubungkan ke endpoint arsip aktif**. Sebelum migrasi nyata, perlu hash snapshot dihitung ulang secara tepercaya di server/database, persetujuan otorisasi akademik individual per siswa di dalam transaksi, audit append-only untuk pembuatan arsip, koordinasi lock ketika laporan konselor belum ada, pemantauan lock timeout/deadlock dan penilaian keamanan `service_role`. Tidak boleh menganggap fungsi ini siap Production hanya karena uji race lulus.

## Pengujian

- `tests/m056-counselor-snapshot-preflight.test.mjs`: cocok/tidak cocok status dan versi, sumber baru dikirim atau ditarik saat pratinjau disusun, gagal DB dan hasil silang siswa/bulan, tanpa memuat teks sensitif pada query.
- `tests/postgrest-m056-atomic-archive.test.mjs`: HTTP ke PostgREST lokal dan DB PostgreSQL sintetis; 8 penyimpanan snapshot identik menjadi **1 arsip baru dan 7 reused**; submitted v2 disimpan, penarikan v3 menolak snapshot lama, draf yang sedang dikoreksi tak memuat catatan, submit ulang v5 menolak v2 dan menyimpan v5. **Ketiga snapshot immutable tetap memiliki hash dan teks sesuai versinya**. Hasil PDF/Excel untuk versi lama, saat koreksi, dan versi baru dibandingkan agar tidak tercampur.
- Uji lock terarah: transaksi PostgreSQL menahan perubahan status konselor yang belum commit; permintaan arsip kandidat di PostgREST harus **menunggu** kunci lalu menolak snapshot yang kedaluwarsa setelah transaksi perubahan commit. Jika sumber belum ada, RPC kandidat menolak alih-alih mengklaim atomisitas.
- Tes akses anonim, seluruh regresi keamanan, privasi, PDF/Excel dan template blanko asli M-001–M-055 tetap dijalankan.

## Batas keamanan / rilis

- Pembacaan pratinjau lain (profil, jurnal, aspek sikap) belum berada di transaksi snapshot bersama; pengujian ini **khusus perubahan konselor**. Jangan mengklaim seluruh data laporan sudah mendapat snapshot serializable.
- Nilai `hash` pada RPC CI masih berasal dari caller `service_role`. Verifikasi DB mandiri terhadap canonical hash, audit penulisan dan hak per siswa harus selesai sebelum penggantian endpoint produksi.
- PDF/Excel berasal **dari isi snapshot arsip yang benar-benar disimpan**, bukan dari pembacaan ulang tabel konselor. Arsip lama tidak diganti diam-diam. Pengguna tetap wajib memeriksa peringatan versi historis M-055 sebelum memakai arsip.
- M-054 koreksi mandiri belum diaktifkan sebagai route/tombol sekolah; migrasi, SOP koreksi setelah dokumen diunduh, keamanan akun individual dan persetujuan penerbitan resmi masih dibutuhkan.
- PR tetap **DRAFT**, tanpa migrasi atau perubahan Supabase staging/Production, tanpa akun asli, tanpa merge main, tanpa Production deploy, tanpa publikasi kepada orang tua, dan **tanpa perubahan desain awal blanko PDF/Excel**.
