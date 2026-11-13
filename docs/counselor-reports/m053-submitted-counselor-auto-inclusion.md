# M-053 — Laporan konselor otomatis masuk draf laporan orang tua setelah dikirim

**Keputusan alur (27 Oktober 2026):** tidak diperlukan verifikasi/approval Admin Akademik untuk menyertakan laporan konselor pada laporan bulanan orang tua. Setelah konselor menekan **Kirim Laporan** dan data tersimpan dengan status `submitted`, catatannya dapat langsung diambil oleh **pratinjau internal laporan orang tua** untuk siswa dan bulan yang sama. Pengiriman ini **bukan** penerbitan/pengiriman resmi kepada orang tua.

## Aturan status

| Status laporan konselor | Masuk draf laporan orang tua? | Keterangan |
|---|---|---|
| `draft` | **Tidak** | Belum dikirim konselor; isi tidak boleh bocor |
| `submitted` | **Ya** | Langsung tersedia sesudah tombol Kirim Laporan |
| `verified` | **Ya** | Kompatibilitas histori laporan yang dahulu disetujui |
| `revision_requested` | **Tidak** | Historis perlu perbaikan; jangan tarik isi yang sedang dikoreksi |
| Lainnya / tidak diketahui | **Tidak** | Fail closed |

Tidak ada langkah `verify` dalam alur normal baru. Tombol verifikasi maupun permintaan revisi dihapus dari halaman daftar Admin Akademik; halaman menjadi **pemantauan baca-saja**. Endpoint dan aksi lama dipertahankan untuk kompatibilitas histori, namun **tidak digunakan oleh antarmuka baru**. Ke depan, tata cara koreksi setelah laporan sudah dikirim perlu disepakati tersendiri sebelum aktivasi operasional.

## Implementasi pada branch pengembangan

- `server/api/_lib/counselorParentDraftPolicy.js`: aturan tunggal `submitted` + `verified` untuk internal preview/ekspor. Laporan yang masih `draft` atau `revision_requested` tidak lolos.
- `server/api/_lib/studentMonthlyPreview.js`: query per siswa dan bulan kini `status=in.(submitted,verified)`, bukan `status=eq.verified`. Pemanggil dan fungsi pembangun snapshot sama-sama memastikan hanya status yang diizinkan yang masuk. Pesan kelengkapan menjadi **Belum ada laporan konselor yang dikirim**.
- `server/api/_lib/reportBlankoXlsx.js`, `server/api/_lib/reportDraftPdf.js`, `server/api/_lib/reportReadableDraftPdf.js` dan `server/api/_lib/reportDraftLayout.js`: pengaman status ulang saat ekspor, bahkan pada snapshot lama/yang tidak konsisten. Catatan `submitted` ditampilkan; konten `draft` dan `revision_requested` tetap tersembunyi. **Tidak mengubah grid, merged cells, font, warna, logo ataupun ukuran blanko PDF/Excel asli.**
- `src/features/counselor/CounselorReportPage.jsx`: tombol **Kirim Laporan**, konfirmasi bahwa catatan otomatis masuk draf laporan setelah dikirim dan terkunci; tidak ada pesan menunggu verifikasi.
- `src/features/admin/counselor/AdminCounselorPage.jsx` dan `src/features/admin/shared/AdminNav.jsx`: daftar laporan konselor baca-saja, bukan halaman approval; status terkirim, arsip lama dan riwayat revisi dibedakan.
- `src/features/admin/reports/AdminStudentReportPreviewPage.jsx`: informasi bahwa catatan konselor diikutkan otomatis setelah dikirim; laporan masih DRAF INTERNAL.

## Bukti pengujian

- `tests/m053-counselor-auto-inclusion.test.mjs`: satu aturan status untuk query, snapshot, layout ringkasan, dan antarmuka; memastikan `draft`/`revision_requested` tidak dapat disisipkan lewat pemanggilan langsung.
- `tests/student-report-preview.test.mjs`: query hanya siswa dan bulan terkait, `submitted` langsung muncul dan `draft` serta revisi tidak ditampilkan; `verified` historis tetap kompatibel.
- `tests/postgrest-counselor-workflow.test.mjs`: alur dari submit RPC nyata di PostgREST lokal mengembalikan laporan **langsung setelah submit sebelum verifikasi lama**. Pada status revisi ditolak lalu setelah submit ulang langsung tersedia lagi. Uji akses anonim dan audit tetap ada.
- `tests/report-draft-formats.test.mjs`, `tests/report-blanko-layout.test.mjs`: PDF dan Excel menampilkan catatan `submitted` termasuk teks panjang dan appendix, tetapi tetap menyembunyikan catatan `draft`/`revision_requested`; perlindungan template, struktur blanko dan status DRAF INTERNAL terus diuji.
- Seluruh rangkaian keamanan, database CI sementara, PDF/XLSX, dan build aplikasi harus lulus CI sebelum milestone dinyatakan selesai.

## Penting: batas penerbitan

**Otomatis masuk draf** berarti data tersedia sewaktu pratinjau internal atau arsip draf baru dibuat **setelah** konselor mengirim. Arsip draf lama tidak diam-diam ditimpa, karena arsip memakai snapshot immutable. Untuk melihat pembaruan, muat ulang pratinjau/buat snapshot draf baru. **Tidak ada sistem pengiriman/akses langsung untuk orang tua yang diaktifkan.**

Pengiriman resmi kepada orang tua masih memerlukan kebijakan sekolah terkait kelengkapan, koreksi, persetujuan penerbitan keseluruhan rapor, otorisasi per siswa, keamanan autentikasi individual, dan perlindungan data pribadi. Keputusan menghapus *verifikasi laporan konselor* tidak sama dengan menghapus pemeriksaan keamanan atau penerbitan keseluruhan rapor.

**Tetap berlaku:** PR Draft, tidak merge main, tidak mengubah database staging/Production, tidak aktifkan autentikasi staf nyata, tidak menerbitkan laporan ke orang tua, dan tidak mengubah desain blanko PDF/Excel asli.
