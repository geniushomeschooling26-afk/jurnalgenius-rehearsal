# M-084 — Bukti hash SHA-256 yang dihitung PostgreSQL (CI-only)

**31 Oktober 2026 — hanya untuk pengujian Docker lokal. PR #3 tetap Draft.** Tahap ini memperbaiki *cakupan bukti*, **tidak mengubah** RPC arsip aktif, migrasi Supabase sekolah, atau output PDF/Excel.

## Bukti awal

Pada commit `d7b4e5c0409b3c7cd8332765bee1eecfe16c7519`, pemilik repository telah membuktikan melalui PowerShell: **M-077 4/4, M-079 3/3, M-080 2/2, M-082 3/3, M-083 3/3 — semuanya PASS** (15 tes HTTP). M-083 menunjukkan rollback atomik untuk student, gate, audit, dan revisi master di database fiktif. Belum ada hasil QA offline M-082/M-083 dalam pesan tersebut.

## Kekurangan yang ditemukan

`tests/fixtures/m058-multisource-atomic-snapshot.sql` hanya memvalidasi `p_hash` menggunakan pola 64 karakter hex, lalu menyimpannya. Ini **bukan verifikasi** bahwa hash benar-benar dihasilkan dari `p_snapshot`. M-074/M-076/M-079 memakai placeholder hash untuk membuktikan transaksi, bukan kriptografi.

`server/api/_lib/studentReportDraftArchives.js` sebenarnya sudah menghitung digest SHA-256 dari fungsi `canonical(snapshot)` berbasis JSON.stringify objek dengan kunci terurut. Tetapi prototipe RPC M-058 tidak menghitung ulang digest yang sama di database, dan menerima panggilan `service_role` dengan hash buatan yang tampak valid.

## Eksperimen M-084

`tests/fixtures/m084-server-digest-proof.sql` menyediakan fungsi sementara `public.m084_postgres_snapshot_digest(jsonb,text)`, `SECURITY INVOKER`, EXECUTE hanya `service_role`. PostgreSQL 16 mengubah snapshot menjadi representasi JSONB, meng-encode menjadi UTF-8, kemudian memanggil fungsi SHA-256 bawaan `pg_catalog.sha256(bytea)`. Opsional hash yang diklaim pemanggil dibandingkan dengan digest yang dihitung PostgreSQL: jika tidak cocok, kembalikan `HASH_MISMATCH`. Fungsi ini **tidak menyimpan arsip**, tidak menyentuh sumber sekolah, dan membatasi ukuran input sebelum menghitung.

`tests/m084-server-digest-postgrest.test.mjs` menambahkan tiga pengujian HTTP:
1. Nilai digest dari PostgreSQL harus cocok dengan perhitungan Node.js `crypto.createHash('sha256')` atas byte UTF-8 serialisasi **yang dikirim oleh PostgreSQL**, termasuk nilai Unicode.
2. Urutan kunci JSON objek yang berbeda tidak mengubah hash JSONB; perubahan nilai berubah hash; hash palsu atau hash lama ditolak.
3. Input non-objek dan pemanggil anonim ditolak.

Satu tes kontrak offline tambahan memastikan fungsi bersifat CI-only, tidak diaktifkan di API sekolah, tidak membuat arsip, dan runner tetap menggunakan Docker internal `--internal` tanpa host port, volume atau kredensial sekolah.

### Batas penting: serialisasi hash belum kompatibel

**`jsonb::text` PostgreSQL tidak dijamin sama byte-for-byte dengan `canonical(snapshot)` milik Node.js.** Contoh perbedaan: penempatan spasi, urutan representasi, serialisasi angka, serta variasi Unicode/kunci. Karena itu M-084 baru membuktikan bahwa database dapat menghitung dan memverifikasi hash **menurut representasinya sendiri**, bukan bahwa digest DB cocok dengan hash arsip aplikasi yang sudah ada. Jangan gunakan M-084 untuk menggantikan `snapshotDigest` atau menambah constraint/trigger Production sebelum menyelesaikan canonicalization lintas bahasa, legacy archive compatibility, dan pengukuran performa.

## Windows PowerShell

Dari checkout `feat/counselor-report-foundation` yang bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target baru, bukan PASS:** 32 tes Node offline; 18 HTTP PostgREST total (M-077 4, M-079 3, M-080 2, M-082 3, M-083 3, M-084 3). Runner mencetak `M-084 PASS: PostgreSQL-computed digest rejects tampered caller hash; no archive changes.` hanya setelah tes sukses.

## Syarat sebelum Production

Masih perlu satu format canonical digest yang disepakati dan teruji lintas Node+PostgreSQL; pemeriksaan identitas/izin siswa dan sesi staf yang aman dalam **satu transaksi**; semua writer per siswa/jurnal/master harus ikut sinkronisasi; audit append-only dan rollback end-to-end; batas sumber, beban dan retry/deadlock; persetujuan rilis yang eksplisit. M-058 masih memakai global SHARE locks; M-059/M-082 masih bisa dilewati PATCH langsung.

**Jangan merge/deploy PR #3, jangan mengakses database Supabase sekolah, jangan mengubah laporan orang tua PDF/Excel.**
