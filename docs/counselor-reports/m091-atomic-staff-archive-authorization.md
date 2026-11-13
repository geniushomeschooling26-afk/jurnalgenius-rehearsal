# M-091 — Kontrak atomik otorisasi staf, sumber arsip dan audit

**3 November 2026 — Jurnal Genius — hanya kontrak dan tes offline.** Keterpaduan transaksi yang dijelaskan di sini **belum diimplementasikan** pada endpoint aktif maupun pada Supabase sekolah. PR #3 tetap Draft; tidak ada perubahan login, migrasi, atau penerbitan laporan.

## Bukti landasan

Pada hasil PowerShell terbaru, pengguna mengonfirmasi **41/41 PASS** untuk `npm run qa:offline` setelah perbaikan M-082 di commit `7ffc5c8`. Bukti Docker sebelumnya adalah **35/35 HTTP PASS** M-077 sampai M-089, pada commit `ccf5ed1`. Keduanya membuktikan perilaku uji spesifik, bukan keamanan Production.

M-090 sebelumnya mendokumentasikan 14 syarat rilis, semuanya belum terpenuhi. Pemeriksaan kode menunjukkan API arsip aktif `server/api/admin/report-draft-archives.js` masih menggunakan `requireAcademicSession` lama, sementara fondasi staf individual M-047, guard endpoint M-048 dan otorisasi objek M-049 belum diaktifkan.

## Tujuan M-091

Membuat kontrak **satu transaksi** untuk penciptaan arsip DRAF INTERNAL, dengan identitas staf individual yang benar, izin eksplisit untuk siswa yang tepat, pembacaan sumber tepercaya, hash tepercaya, penyimpanan arsip immutable dan audit aktor yang *commit atau rollback bersama*. Ini kontrak desain, bukan fungsi keamanan yang bisa dipakai saat ini.

Manifest `tests/fixtures/m091-atomic-archive-authorization-contract.json` mengatur 12 langkah berurutan:

1. Server memeriksa path, method, origin, CSRF, body dan rate limit, memperoleh digest sesi **dari cookie terverifikasi**, bukan `staffId`, `role`, token atau hash yang diberikan dalam JSON.
2. Database memulai transaksi.
3. Dalam transaksi, database memverifikasi sesi masih aktif, belum kedaluwarsa/dicabut, role `academic_admin`, status staf aktif, dan `auth_epoch` cocok. Baris identitas/sesi perlu penguncian yang mencegah pergantian izin pada saat pemeriksaan dan pemakaian.
4. Dalam transaksi yang **sama**, periksa izin `draft_archive:create` terhadap UUID siswa yang tepat, dengan penguncian baris izin sehingga pencabutan bersaing secara aman.
5. Ambil shared-master epoch sesuai protokol semua writer.
6. Ambil gate siswa dan koordinasi jurnal termasuk keanggotaan lama/baru dengan urutan kunci yang disepakati.
7. Baca dan validasi siswa, profil, sikap, jurnal, label guru/mapel dan laporan konselor `submitted` dari sumber DB. Tolak data yang terpotong/berubah.
8. Bentuk snapshot dan metadata `missing`/`warnings` dari sumber tepercaya, bukan teks rekaan pemanggil.
9. Hitung digest dari **satu representasi kanonik** yang kompatibel lintas runtime. Paritas Node/PostgreSQL belum tersedia.
10. Insert atau verifikasi isi arsip immutable, dengan penanganan idempotensi dan benturan hash.
11. Tambah audit yang menyimpan identitas staf terverifikasi, ID permintaan unik, siswa, bulan, dan identitas arsip, **dalam transaksi yang sama**.
12. Commit atomik. Kesalahan dalam sesi, izin, snapshot, hash, insert maupun audit harus rollback seluruh transaksi.

## Temuan dan syarat teknis

Pola uji untuk sesi dan `auth_epoch` telah tersedia pada `tests/fixtures/m047-staff-sessions.sql`, otorisasi scope objek pada `m049-scoped-object-atomic-audit.sql`, serta audit idempoten dan kunci data pada `m050-concurrent-audit-idempotency.sql`. M-091 **tidak mengaktifkan** atau menyalin salah satu fixture itu ke Supabase Production; perilakunya masih perlu dibuktikan pada rancangan arsip yang sebenarnya.

Yang harus diuji pada tahap PostgreSQL berikutnya: pencabutan sesi/scope yang terjadi serentak dengan penyimpanan, perubahan role yang dikembalikan seperti semula tetapi `auth_epoch` sudah berganti, staf auditor mencoba membuat arsip, substitusi siswa, bypass `service_role`, konflik request idempotensi, perubahan jurnal yang menyebabkan phantom, kegagalan audit yang harus menggagalkan arsip, serta retry dan deadlock. **Otorisasi di HTTP preflight saja tidak cukup**, karena ada jeda sebelum transaksi arsip.

M-089 masih menggunakan definer superuser yang hanya sah untuk eksperimen Docker. Jangan mencontohnya di Production: perlu pemilik fungsi dengan hak paling rendah yang didokumentasikan dan ditinjau RLS/grant-nya, serta jalur layanan yang tidak menerima klaim identitas staf dari browser. M-058 masih memiliki global SHARE TABLE locks dan belum semua writer mengikuti gate. Menutup bypass raw RPC hanya di fixture M-089 belum menutupnya pada database sekolah.

## Perubahan dan cara memeriksa

- `tests/fixtures/m091-atomic-archive-authorization-contract.json`: langkah transaksi, kasus penolakan, dependensi, dan larangan aktivasi.
- `tests/m091-archive-authorization-contract.test.mjs`: **enam tes offline** mengenai urutan transaksi, status sesi, scope siswa, audit, fail-closed, paritas dengan fixture M-047/M-049/M-050, serta tidak adanya integrasi endpoint aktif.
- `package.json`: menambahkan enam tes M-091 ke `npm run qa:offline` melalui suite Node yang baru.

Dari checkout `feat/counselor-report-foundation` yang bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline

Target terbaru adalah **47/47 Node offline**, yaitu 41 tes yang sebelumnya telah terbukti PASS ditambah enam tes M-091. Ini **target, bukan hasil eksekusi**; tidak perlu Docker baru karena M-091 hanya memeriksa kontrak source dan metadata.

## Status keamanan

**Tidak aman untuk Production.** Seluruh 14 gate rilis M-090 tetap false, termasuk otorisasi staf yang dievaluasi dalam transaksi arsip. M-091 tidak membuat RPC atau tabel berhak tinggi baru, tidak menyentuh akun staf sekolah, tidak mengubah PDF/Excel, dan tidak memperkenalkan verifikasi akademik pada laporan konselor: `submitted` tetap langsung ikut DRAF INTERNAL orang tua, tanpa penerbitan final otomatis.

Jangan merge/deploy PR #3 atau mengaktifkan desain ini tanpa pengujian transaksional dan persetujuan eksplisit.
