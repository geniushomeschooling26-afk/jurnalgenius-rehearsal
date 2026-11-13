# M-034 — Isolasi konteks siswa/bulan dan respons arsip yang terlambat

**Tanggal:** 24 Oktober 2026. **Status:** Perbaikan di Preview; desain laporan asli tetap.

## Masalah yang ditangani

Panel `Arsip Draf & Ekspor Internal` dapat menerima respons daftar arsip atau penyimpanan snapshot setelah admin mengganti siswa/bulan. Pada kode sebelumnya, penyimpanan tidak memakai sinyal pembatalan, tidak mengunci respons pada konteks pemanggil, dan pesan berhasil yang terlambat bisa tampil pada konteks siswa berikutnya. `AbortController` sendiri tidak cukup, karena server/adapter bisa saja sudah memproses request dan mengembalikan data lama.

## Implementasi M-034

1. `src/features/admin/reports/archiveSelectionGuard.js`: pembanding `studentId + month` dengan **generasi monoton naik**, sehingga pola A → B → A tetap menolak hasil A yang berasal dari permintaan pertama (ABA race).
2. `DraftArchivesPanel.jsx`: setiap pemuatan, penyimpanan, dan pengunduhan mendapat token konteks awal. Respons hanya boleh mengubah UI atau memulai unduhan jika token masih berlaku dan permintaan tidak dibatalkan. Pergantian siswa/bulan membersihkan daftar, loading, error, pesan, dan status tombol *sebelum paint*. Efek cleanup juga membatalkan permintaan saat panel dilepas.
3. GET daftar dan POST penyimpanan memakai `AbortController`; tombol mencegah dua operasi `create`/`download` berjalan serentak sebelum React sempat merender ulang. Jika POST lama sudah sampai ke server, snapshot immutable siswa lama **mungkin tetap dibuat**, tetapi tidak diberi label berhasil sebagai arsip siswa baru; saat siswa lama dipilih lagi, admin dapat memuat ulang arsip.
4. Respons GET, POST, dan metadata item unduhan diverifikasi untuk UUID, status `draft`, format checksum SHA-256, tanggal valid, serta siswa/bulan yang sama. List duplikat atau berisi data salah konteks ditolak seluruhnya. UI menampilkan pesan untuk memuat ulang, bukan merender arsip salah siswa.
5. `server/api/_lib/studentReportDraftArchives.js` melakukan pemeriksaan serupa pada hasil query database sebelum mengembalikan daftar/snapshot. Metadata tidak cocok menghasilkan `409 DRAFT_ARCHIVE_SCOPE_MISMATCH`; bukan mengganti siswa atau menyembunyikan kejanggalan.
6. File PDF/Excel, desain blanko, formatter, sesi akademik, snapshot hash, dan keamanan arsip yang tersimpan **tidak diubah**.

## Tes regresi

`tests/report-archive-scope.test.mjs` membuktikan:
- A → B → A tidak memakai kembali respons A lama.
- A pada September dan A pada Oktober bukan konteks yang sama.
- Backend memfilter siswa dan bulan serta menolak baris silang, duplikat, dan metadata salah.
- POST arsip ditolak jika respons DB mengaku siswa, bulan, status, atau hash berbeda.
- Panel harus mengunci semua tiga operasi dan membatalkan permintaan saat pilihan berubah atau halaman ditutup.

CI workflow menjalankan tes baru bersama regresi sesi akademik, format draft asli, PDF/Excel, dan database isolated PostgREST.

## Batas dan pengujian berikutnya

CI menguji fungsi pengaman dan integritas; *browser race testing* dengan perubahan pilihan yang sangat cepat dan jaringan lambat masih bisa dilakukan secara manual memakai data **fiktif** di Vercel Preview. Perilaku server saat request POST dibatalkan tidak ditafsirkan sebagai pembatalan transaksi DB—karena snapshot bisa sudah tersimpan.

Tidak ada perubahan ke Supabase Production, data asli siswa, desain laporan, parent-facing issuance, atau branch `main`. PR #3 tetap Draft dan rilis tetap diblokir sampai persetujuan akademik.
