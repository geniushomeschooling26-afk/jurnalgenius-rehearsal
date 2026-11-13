# M-065 — Batas Struktur Metadata Arsip Internal (CI-only)

**29 Oktober 2026.** Branch `feat/counselor-report-foundation`; PR #3 tetap **Draft**.

## Konteks

M-063/M-064 membuat validasi awal pada kandidat transaksi M-058 menolak field wajib yang tidak ada dan tipe JSON yang salah. Kandidat ini masih menerima beberapa metadata tambahan dari pemanggil, terutama `missing`, `warnings` dan key yang belum dikenal. Arsip internal berbasis snapshot tidak seharusnya menerima field tambahan tanpa disengaja.

## Perubahan diterapkan

- `tests/fixtures/m058-multisource-atomic-snapshot.sql` menolak key tambahan di tingkat snapshot, objek profil, objek sikap, serta objek konselor (ketika ada). Perbandingan menggunakan operator JSONB `-` dengan daftar key yang diperbolehkan, dan dilakukan **sebelum** `LOCK TABLE`.
- Array `missing` dan `warnings` harus berisi teks, maksimal **64 entri** per array dan **500 karakter** per entri. Tipe JSON lain (angka, boolean, object, atau array) ditolak dengan `INVALID_SNAPSHOT`.
- Pembatasan ini sengaja hanya validasi **struktur dan ukuran metadata**, bukan pembuktian kebenaran isinya. Isi peringatan dan kelengkapan, nilai `updatedAt`, serta hash SHA-256 masih perlu dihitung/diturunkan oleh sisi DB atau layanan tepercaya dalam desain Production. Jangan menganggap metadata yang lolos skema otomatis benar.
- `tests/m058-atomic-snapshot-smoke.sql` ditambah kasus untuk root key baru, key profil/sikap yang tidak dikenal, isi peringatan berupa object, daftar missing berupa angka, satu peringatan sepanjang 501 karakter dan 65 entri missing. Seluruh smoke menjalankan transaksi yang **ROLLBACK**.
- `tests/m058-multisource-candidate-isolation.test.mjs` menjaga keberadaan pembatasan dan test case tersebut.

## Verifikasi

Commit implementasi pada branch: `57147ee5d1b99557c41a4b8598d37d90c8e1049e`. Peninjauan langsung terhadap tiga blob GitHub pada commit ini mengonfirmasi seluruh penanda guard, urutannya sebelum penguncian, regresi dan `ROLLBACK`, serta sintaks JavaScript tes dapat diparse.

**Ini bukan hasil eksekusi PostgreSQL.** GitHub Actions sejak M-058 masih mengembalikan job gagal **tanpa runner** (`steps=[]`), sehingga SQL dan PostgREST terbaru belum dapat dinyatakan PASS. Sesi pengembangan lokal ini memiliki Node.js tetapi tidak memiliki PostgreSQL atau Docker. Setelah runner GitHub tersedia, perlu menjalankan seluruh `security-and-regression` dan `database-constraints` pada **SHA identik**, serta memperbaiki kegagalan nyata bila ditemukan.

## Gerbang keamanan yang tetap berlaku

- Fungsi M-058/M-059/M-062 hanya berada dalam `tests/fixtures`, bukan migrasi Supabase dan **tidak** dipanggil endpoint laporan aktif. Penguncian `LOCK TABLE ... SHARE` M-058 adalah contoh CI yang menghambat semua penulis dan **bukan** strategi Production.
- Integrasi semua jalur penulis (jurnal bersama, perubahan guru/mapel, profil, nilai sikap, konselor), otorisasi staf per siswa, audit append-only, proteksi request replay, dan hash snapshot yang dihitung tepercaya dalam satu transaksi belum selesai.
- Laporan konselor `submitted` tetap langsung masuk **draf internal laporan orang tua**, tanpa persetujuan Admin Akademik; belum ada penerbitan kepada orang tua.
- PR tetap Draft. Tidak ada merge ke `main`, migrasi/tulis Supabase staging/Production, deploy Production, aktivasi login staf sekolah, maupun perubahan desain asli blanko PDF/Excel.
