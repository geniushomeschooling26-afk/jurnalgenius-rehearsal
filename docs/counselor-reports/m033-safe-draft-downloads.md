# M-033 — Unduh arsip draf dengan penanganan error dan keamanan format

Tanggal 24 Oktober 2026. Branch `feat/counselor-report-foundation`. **Desain blanko PDF dan Excel awal tidak diubah.**

## Masalah awal

`DraftArchivesPanel.jsx` menggunakan tautan langsung `<a href="/api/admin/report-draft-archives/.../export?format=pdf|xlsx">`. Ketika token akademik kedaluwarsa atau server mengembalikan JSON error (404/503), browser dapat beralih halaman atau mengunduh dokumen error; admin tidak mendapat penjelasan dalam panel. Ketika hash arsip rusak, backend mengembalikan 503 generik dan tidak membedakannya dari kegagalan jaringan.

## Implementasi

1. `src/features/admin/reports/draftArchiveDownload.js` memakai `fetch` dengan `credentials:'same-origin'`, `cache:'no-store'`, `redirect:'error'`, dan MIME `Accept` terarah. Hanya format `pdf` atau `xlsx` dan UUID/bulan yang valid boleh diproses.
2. Error HTTP 401, 403, 404, 409, 429, 503 dipetakan menjadi pesan aman berbahasa Indonesia. Raw internal backend errors tidak ditampilkan. Status 401 memanggil `onSessionExpired` dan kembali ke alur login akademik.
3. Respons sukses harus HTTP 200, `Content-Type` persis sesuai format, blob berisi data, serta magic header PDF (`%PDF-`) atau Excel ZIP (`PK\\x03\\x04`). HTML/JSON, hasil kosong, atau format salah tidak disimpan. Nama file disusun lokal `JurnalGenius-DRAF-YYYY-MM-8karakterID.pdf|xlsx`, tanpa mempercayai nama file dalam header HTTP.
4. Panel mengganti tautan unduh dengan tombol berstatus `Mengunduh...`, indikator `aria-busy`, dan pesan berhasil **memulai** unduhan (bukan mengklaim browser selesai menyimpan). Tombol lain dinonaktifkan selama proses. `AbortController` membatalkan unduhan lama ketika siswa/bulan berubah atau komponen dilepas.
5. API `server/api/admin/report-draft-archives/[id]/export.js` mengembalikan HTTP `409` dan kode `DRAFT_ARCHIVE_INTEGRITY_ERROR` bila digest arsip tidak cocok. API **tidak** mengirim header attachment atau berkas ketika integritas gagal. Log internal tetap mencatat kejadian.
6. Aturan keamanan sebelumnya tetap: sesi admin akademik ganda, rate limit, snapshot immutable, PDF/XLSX `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`, dan `Cache-Control: no-store, private`.

## Bukti tes

`tests/report-draft-download-client.test.mjs`: validasi request same-origin, MIME dan filename lokal, input invalid sebelum jaringan, enam kelas status error, HTML login, file palsu, payload kosong, kegagalan jaringan, pembatalan, tombol serta alur sesi.

`tests/report-draft-download.test.mjs`: pengujian backend integritas menjadi HTTP 409; baik PDF maupun XLSX tidak dipulangkan ketika checksum rusak.

GitHub Actions pada commit `331eebdde03a38f18e0c6b9e27faae026ae7f659` melaporkan **126/126 tes aplikasi PASS**, build React PASS, dan `database-constraints` PASS.

## Batas pengujian

- Penerimaan berkas yang benar tetap diverifikasi pada server melalui `buildDraftPdf` dan `buildDraftXlsx`; pemeriksaan magic bytes di browser merupakan perlindungan tambahan, bukan validasi lengkap dokumen.
- Pengujian otomatis tidak berarti tombol simpan asli telah diuji pada setiap browser/perangkat. Validasi manual di Vercel Preview dengan **data fiktif** masih dianjurkan.
- Tidak menulis data Production, tidak mengubah database, tidak mengaktifkan format alternatif M-030, tidak merge ke `main`, dan tidak menerbitkan laporan untuk orang tua. PR #3 tetap **DRAFT**.

## Uji manual di Preview

Login Admin Akademik (staging), buka Laporan Siswa → Arsip Draf & Ekspor Internal, unduh PDF Draf dan Excel Draf. Pastikan nama file mengandung `DRAF` dan blanko asli masih sama. Uji juga sesi akademik kedaluwarsa, arsip ID yang tidak tersedia, dan kegagalan jaringan; pastikan panel tidak beralih ke halaman error mentah.
