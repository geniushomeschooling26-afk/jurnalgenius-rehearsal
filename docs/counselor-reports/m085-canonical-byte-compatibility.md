# M-085 — Perbandingan hash Node dan PostgreSQL serta batas teks JSON kanonik

**31 Oktober 2026 — hanya eksperimen Docker lokal, tanpa deploy.** PR #3 tetap Draft. Bukti pemilik pada M-084: 18 tes HTTP PostgREST PASS di commit `3c923430ba944aec26515f91e777a7cd66704c91`. Bukti ini membuktikan SHA-256 DB atas byte serialisasinya sendiri, bukan kesetaraan dengan `snapshotDigest()` Node.

## Masalah yang dibuktikan

Aplikasi memakai `canonical(snapshot)`, yang mengurutkan kunci objek lalu `JSON.stringify` tanpa spasi untuk menghitung SHA-256. PostgreSQL memakai `jsonb::text`, yang dapat menambahkan spasi, mengurutkan kunci dan merepresentasikan angka secara berbeda. Objek JSON dengan nilai sama tidak menjamin serialisasi UTF-8 yang sama. Karena itu hash M-084 **tidak boleh langsung menggantikan hash aplikasi**.

## Pengujian M-085

- `tests/helpers/m085-js-canonical-reference.mjs`: salinan persis fungsi kanonik privat yang ada di `server/api/_lib/studentReportDraftArchives.js`, hanya untuk tes. Tes offline menggunakan pembandingan teks fungsi secara utuh supaya perubahan fungsi aktif yang tidak diikuti pembaruan tes menggagalkan QA.
- `tests/fixtures/m085-canonical-transport-proof.sql`: RPC sementara `m085_transport_digest_check(snapshot,serialized,claimedHash)`, `SECURITY INVOKER` dan `service_role` saja. DB memeriksa JSON teks dapat diparse dan semantik JSONB sama dengan snapshot, kemudian menghitung SHA-256 **atas byte teks UTF-8 yang diberikan** dan membandingkan hash. Ia mengembalikan `canonicalEnforced:false` secara eksplisit; **DB tidak memverifikasi bahwa teks tersebut kanonik**.
- `tests/m085-cross-runtime-digest-postgrest.test.mjs`: empat tes HTTP:
  1. menunjukkan byte/digest Node dan `jsonb::text` PostgreSQL berbeda untuk objek fiktif dengan Unicode;
  2. memverifikasi PostgreSQL bisa menghitung ulang SHA-256 dari **teks kanonik Node yang ditransport**, menolak hash palsu dan konten JSON berbeda;
  3. **kontrol negatif:** teks JSON dengan spasi dan urutan kunci lain, tetapi data sama dan hash yang cocok dengan teks tersebut, tetap diterima. Ini adalah *kelemahan*, bukan bukti keamanan kanonisasi;
  4. menolak teks JSON rusak/input kosong dan akses anonim.
- Satu tes kontrak offline memastikan fungsi aktif tidak disentuh, helper menyalin fungsi kanonik secara akurat, SQL hanya berada di fixture tes, PostgREST internal tanpa port host dan resource sementara dibersihkan.

### Konsekuensi

Verifikasi **hash atas byte yang diberikan** dan kesetaraan JSON semantik belum cukup untuk menegakkan *satu representasi kanonik* dari dokumen yang sama. Klien `service_role` yang bisa memilih teks secara bebas masih dapat membuat hash berbeda untuk objek JSON yang sama. Karena itu M-085 sengaja **tidak menambahkan constraint digest ke tabel arsip** dan tidak mengubah `snapshotDigest()`.

Langkah produksi setelah ini membutuhkan pilihan yang diuji lintas bahasa:
- penulisan arsip lewat jalur tepercaya yang membangun snapshot, menserialisasi secara kanonik, memvalidasi seluruh sumber, menulis audit dan arsip dalam **satu transaksi**, sambil mencegah penulis langsung lain melewati protokol; atau
- kanonisasi PostgreSQL yang identik byte-for-byte dengan Node untuk seluruh tipe yang diizinkan, termasuk angka, Unicode, kunci, dan metadata. Belum tersedia.

## Jalankan di Windows PowerShell

Gunakan checkout `feat/counselor-report-foundation` yang bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target baru, bukan bukti eksekusi:** 33 tes QA offline (32 sebelumnya + 1) dan 22 tes HTTP (M-077 4, M-079 3, M-080 2, M-082 3, M-083 3, M-084 3, M-085 4). Pesan akhir yang diharapkan:

    M-085 PASS: Node/PostgreSQL serialization gap and noncanonical transport bypass verified.

Dokumen ini tidak mengubah Supabase sekolah/staging/Production, migrasi, API aktif, desain PDF/Excel, ataupun keputusan konselor `submitted` langsung masuk draf internal orang tua tanpa verifikasi wajib. PR #3 wajib tetap Draft dan tidak di-merge/deploy tanpa persetujuan eksplisit.
