# M-090 — Pemeriksaan kesiapan otorisasi arsip per staf

**3 November 2026 · status: review_only_not_activated.** Dokumen ini **tidak mengaktifkan** perubahan autentikasi atau izin apa pun pada sekolah. PR #3 harus tetap Draft dan belum boleh di-merge atau dipakai Production.

## Bukti M-089

Pemilik repository mengirim hasil PowerShell dari SHA `ccf5ed1b37eb8ff244e854138bcad22e4eaac3ca`: **35/35 tes PostgREST HTTP PASS**. M-089 menunjukkan bahwa pencabutan izin langsung ke M-058/M-086/M-088 dan `INSERT` tabel arsip dapat diuji, sementara satu jalur perantara masih dapat membuat dan menggunakan ulang arsip fiktif. Pengujian itu dilakukan pada PostgreSQL sementara di Docker, **bukan pada sekolah**. Hasil QA Node offline terkini belum diberikan dalam log ini.

## Audit terhadap kode aktif

Endpoint `server/api/admin/report-draft-archives.js` memakai `requireAcademicSession` dari `academicAuth.js` dan kemudian memanggil `createReportDraftArchive(studentId,month)`. Sesi Admin Akademik lama membuktikan akses akademik, tetapi bukan **identitas staf individual yang dapat dicabut**, bukan izin terhadap siswa tertentu, dan bukan audit otorisasi yang dibawa ke transaksi SQL penyimpanan.

Fondasi berikut **sudah ada tetapi masih nonaktif**:
- M-047: `staffIndividualSession.js` — cookie staf individual, verifikasi status/revocation dan epoch otorisasi database.
- M-048: `staffAcademicEndpointGuard.js` — kebijakan metode/path, origin, CSRF, role dan rate limit. Kode sendiri menyatakan guard tidak menggantikan otorisasi objek dalam transaksi.
- M-049: `staffAcademicObjectScope.js` — adapter ke RPC hak akses per siswa/arsip. Pengecekan di request terpisah **tidak cukup**; penulisan dan audit harus berada dalam transaksi database yang sama.

M-089 menggunakan `SECURITY DEFINER` dari pemilik fungsi berhak tinggi di **container Docker** dan hanya menerima `service_role`. Karena `service_role` merupakan kredensial aplikasi server, bukan identitas seorang pegawai, keberhasilan M-089 tidak menjamin bahwa staf pengguna tertentu berhak membuat arsip siswa tertentu. Fungsi definer ini **jangan dijadikan migration Supabase**, dan jangan menyalinnya apa adanya ke Production.

## Kontrak fail-closed M-090

Manifest `tests/fixtures/m090-archive-security-release-gates.json` memuat **14 persyaratan rilis yang semuanya false**, termasuk identitas staf, sesi yang dapat dicabut, izin endpoint dan siswa, audit pada transaksi yang sama, tinjauan pemilik definer/RLS, penutupan jalur tulis langsung, penghapusan global SHARE locks, kerja sama semua penulis sumber, pembentukan snapshot/metadata dari sumber, digest lintas Node/PostgreSQL, pengujian konkurensi/rollback, serta persetujuan eksplisit.

`tests/m090-archive-release-readiness.test.mjs` menambahkan **lima tes regresi Node offline**:
1. Semua release gate masih false, tidak ada klaim siap Production.
2. Endpoint arsip aktif tetap dideskripsikan secara akurat sebagai sesi Admin Akademik, bukan otorisasi staf individual.
3. Modul M-047/M-048/M-049 masih nonaktif.
4. Fungsi definer M-089 diidentifikasi sebagai contoh berhak tinggi, bukan pemeriksa staf atau izin siswa.
5. Konselor `submitted` tetap dapat masuk **DRAF INTERNAL** tanpa verifikasi wajib dan `npm run qa:offline` menjalankan kontrak M-090.

Ini adalah pengujian kesiapan *source-only*, bukan perbaikan keamanan Production. M-090 tidak memperluas hak `service_role`, tidak mengaktifkan OIDC, tidak mengubah sesi/login, tidak menyimpan arsip, dan tidak mengubah API aktif.

## Perintah pengujian Windows

Dari branch `feat/counselor-report-foundation` yang bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline

Target **41 tes Node offline**: sebelumnya 36 + 5 M-090. Ini **target**, bukan bukti PASS. Tidak perlu mengulang seluruh Docker HTTP M-077–M-089 untuk perubahan manifest/dokumentasi/tes source-only ini.

## Keputusan

**Tidak aman untuk Production**. Otorisasi personel nyata harus dipastikan dalam transaksi penyimpanan arsip melalui identitas sesi individual yang tidak dapat dipalsukan dan scope siswa aktual, sebelum menerapkan perubahan izin/fungsi pada lingkungan sekolah. Perlu desain SQL terpisah yang dipunyai role database minimum (bukan postgres superuser), diuji RLS, audit, konkurensi, penulis sumber, dan digest sebelum mendapat persetujuan deploy.

PR #3 tetap Draft; **tidak ada** migrasi sekolah, perubahan akun staf, penerbitan laporan orang tua, atau perubahan desain PDF/Excel. Status laporan konselor `submitted` tetap sesuai kebijakan pratinjau internal.
