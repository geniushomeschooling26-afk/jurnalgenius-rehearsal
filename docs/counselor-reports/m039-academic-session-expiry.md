# M-039 — Sesi admin utama dan akademik dibedakan

**Tanggal:** 26 Oktober 2026. **Lingkup:** PR #3 Draft, branch `feat/counselor-report-foundation`. Desain blanko awal tetap.

## Masalah yang ditemukan

Sebelum M-039, komponen admin privat memanggil `onSessionExpired()` untuk **semua respons HTTP 401**. Halaman `AdminApp` kemudian menutup **sesi admin utama** meskipun yang sebenarnya habis hanya cookie akademik empat jam. Lebih jauh, `requireAcademicSession()` memberi `ACADEMIC_UNAUTHORIZED` untuk *kedua* kegagalan sesi, sehingga klien tidak punya dasar untuk menentukan gerbang login yang benar.

## Perubahan

1. `server/api/_lib/academicAuth.js`: tanpa sesi admin utama yang valid, endpoint terproteksi merespons `401 ADMIN_UNAUTHORIZED`. Jika admin valid tetapi sesi akademik hilang/kedaluwarsa, responsnya `401 ACADEMIC_UNAUTHORIZED`. Keduanya menghentikan akses sebelum query privat, tanpa mengurangi otorisasi.
2. `src/features/admin/academic/academicSessionFailure.js`: hanya `401 ACADEMIC_UNAUTHORIZED` yang dapat kembali ke gerbang password akademik; semua `401` lain yang ambigu ditangani secara **fail closed** sebagai permintaan login admin utama.
3. `AcademicAccessGate.jsx` dan `AdminApp.jsx`: menggunakan callback terproteksi dari gerbang, bukan logout admin langsung untuk semua 401. Saat sesi akademik kedaluwarsa, anak privat di-*unmount*, state sensitif hilang dari tampilan, dan pengguna melihat form password akademik, sementara sesi admin utama tetap ada. Sesi admin yang habis tetap dikembalikan ke login admin.
4. `AcademicAccessGate.jsx` memeriksa ulang sesi setiap **60 detik**, juga pada `window.focus` dan ketika tab kembali terlihat; respons jaringan yang terlambat dari sesi/epoch sebelumnya diabaikan. Jika status sesi tidak dapat diverifikasi, akses data akademik ditutup (fail closed).
5. Penanganan HTTP 401 di pratinjau siswa, arsip/ekspor, biodata akademik, sikap bulanan, dan verifikasi konselor sekarang membawa **objek error beserta kode** ke gerbang. API daftar arsip tidak lagi membuang `error.code`.
6. Tidak ada perubahan skema SQL, unduhan PDF/Excel, snapshot tersimpan, atau password/env. Tidak ada bypass cookie, kenaikan batas rate-limit, maupun integrasi orang tua.

## QA otomatis

- `tests/academic-session-expiry.test.mjs`: membandingkan token kedaluwarsa untuk admin vs akademik pada endpoint pratinjau, daftar arsip, dan unduh; semua merespons 401 dengan kode yang benar dan **tanpa membaca database**. Uji GET sesi akademik menunjukkan `authenticated:false` untuk cookie akademik kedaluwarsa ketika admin utama masih aktif, dan 401 jika admin utama kedaluwarsa.
- Klasifikasi 401 diuji untuk kode valid dan kode ambigu. Uji kontrak UI memastikan pemisahan callback, penguncian ulang berkala/fokus/visibility, dan penerusan kode error ke gerbang.
- Tes ditambahkan ke workflow `Counselor security checks`; regresi keamanan, PDF/Excel dan integrasi PostgreSQL/PostgREST tetap dijalankan.

## QA manual staging (BELUM dijalankan)

Gunakan hanya siswa fiktif dan browser admin yang sudah diotorisasi:

1. Buka Vercel Preview branch, login admin utama lalu akademik. Pastikan Laporan Siswa/Arsip Draf terbuka setelah verifikasi kedua.
2. Di tab browser dengan developer tools dan **tanpa menampilkan token/password dalam rekaman**, hapus hanya cookie `jg_academic_session` pada profil uji, lalu panggil ulang daftar arsip atau unduhan draf. Harus kembali ke form **Verifikasi Password Akademik**, bukan ke halaman Login Admin. Data privat tidak boleh tampak.
3. Login lagi dengan password akademik staging. Harus dapat mengakses halaman berdasarkan izin yang sama, tidak membuat arsip baru dengan sendirinya.
4. Buat sesi admin utama kedaluwarsa pada browser uji (misalnya dengan menghapus cookie `jg_admin_session`). Endpoint privat harus merespons `ADMIN_UNAUTHORIZED` dan aplikasi kembali ke login admin utama.
5. Setelah berhasil login ulang, lakukan switching siswa A→B→A dan unduhan PDF/Excel DRAF yang sudah ada. Periksa tidak ada respon lama yang dimasukkan ke konteks lain.
6. Pastikan tab akademik yang kembali aktif setelah penghapusan cookie akademik terkunci kembali melalui pengecekan fokus/visibility (tanpa perlu menunggu empat jam sungguhan).

**Jangan merekam cookie, password, data siswa nyata atau token pada screenshot/log.** Browser automation login nyata belum digunakan di M-039.

## Gate rilis

**CI otomatis harus PASS**, tetapi QA interaktif staging, pemeriksaan Microsoft Excel desktop untuk laporan panjang, persetujuan kebijakan akademik dan audit identitas admin masih *PENDING* sebelum penerbitan resmi. PR #3 tetap **DRAFT**; tidak merge ke `main`, tidak menyentuh Supabase Production, dan tidak mengaktifkan laporan untuk orang tua.
