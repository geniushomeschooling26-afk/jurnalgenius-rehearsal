# M-040 — Pengikatan sesi Admin Akademik dan audit pemisahan peran

**Tanggal:** 26 Oktober 2026. **Cakupan:** PR #3 masih DRAFT, branch `feat/counselor-report-foundation`, uji data fiktif dan pemeriksaan metadata Supabase **staging saja**. Desain blanko REPORT asli tidak diubah.

## Temuan dan mitigasi

Sebelum M-040, `jg_academic_session` membuktikan bahwa password kedua telah dimasukkan, tetapi tanda tangan cookie ini **tidak terikat dengan `jg_admin_session` yang spesifik**. Secara teoretis cookie akademik dari sesi A bisa digabung dengan token admin utama B yang juga valid. Kedua login adalah password peran bersama (bukan identitas admin per orang), jadi risiko replay lintas login ini masih perlu dibatasi.

Perubahan:
- `server/api/_lib/adminSession.js`: setiap login admin baru membawa nonce acak 128-bit, sehingga dua login yang dimulai dalam detik yang sama menghasilkan **cookie admin berbeda**. Token admin sebelumnya tetap diterima sampai masa berlakunya habis; masa berlaku tidak diubah.
- `verifiedAdminSessionToken(req)` hanya mengembalikan token admin yang HMAC dan kedaluwarsanya telah divalidasi.
- `server/api/_lib/academicAuth.js`: token akademik format v2 membawa hash SHA-256 dari token admin **yang diverifikasi** ketika password kedua berhasil. `hasAcademicSession()` dan `requireAcademicSession()` memerlukan pasangan cookie yang cocok.
- Cookie akademik v1 tidak lagi memberikan akses. Pengguna Preview yang pernah login perlu **memasukkan ulang password akademik sekali** setelah perubahan; tidak perlu mengubah password atau data. Jika cookie dipindah ke login admin berbeda, akses ditolak `401 ACADEMIC_UNAUTHORIZED`.
- Sesi konselor tetap divalidasi terpisah berdasarkan guru aktif; token konselor tidak dapat menjadi cookie admin.
- Tidak ada perubahan ke endpoint ekspor PDF/Excel, nomor sesi, data hasil jurnal, RLS, atau struktur database.

## Bukti tes keamanan

`tests/academic-cross-role-isolation.test.mjs` diperiksa melalui GitHub Actions dan diwajibkan dalam workflow `counselor-security.yml`:
- Token admin A dan B dibuat pada detik yang sama tetapi wajib berbeda.
- Token akademik A valid bersama admin A; tidak valid bersama admin B maupun tanpa cookie admin.
- Tujuh operasi privat (preview, biodata, sikap, daftar arsip, buat arsip, ekspor, dan verifikasi konselor) menolak **guest**, **konselor-only**, **academic-only**, **admin-only**, dan **admin+academic tidak cocok**, sebelum menyentuh database.
- GET pemeriksaan sesi akademik membedakan pasangan valid, hanya admin biasa, dan pasangan lintas login.
- Token admin/akademik tidak dianggap login konselor; jika guru yang terikat dengan cookie konselor tidak aktif, login konselor ditolak.
- Seluruh regresi sebelumnya (M-001–M-039), build frontend, PostgreSQL/PostgREST fiktif tetap diuji.

**GitHub Actions:** [M-040 2/2 PASS](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40267030829) pada commit implementasi `8d4c784029d1913e9624403e74ba7eda15ac7177`.

## Pemeriksaan Supabase staging langsung — read-only

Proyek: `JurnalGenius-Staging` (`jbalmcdlclnipljkurpe`) **ACTIVE_HEALTHY** pada 26 Oktober 2026.

Query katalog PostgreSQL (tidak membaca data siswa ataupun melakukan INSERT/UPDATE/DDL) menunjukkan:
- **12/12 tabel** schema `public` dengan RLS aktif.
- **0/12 tabel** dapat langsung di-SELECT atau di-INSERT oleh role `anon` maupun `authenticated`.
- **0/7 fungsi** yang diperiksa (termasuk `admin_review_counselor_report`, `admin_save_monthly_attitudes`, `admin_save_student_academic_profile`, `counselor_write_report`, `consume_api_rate_limit`, `record_journal_audit`, `rls_auto_enable`) dapat dieksekusi langsung oleh role `anon` atau `authenticated`.
- Supabase Security Advisor mengembalikan **12 temuan level INFO** bertipe `rls_enabled_no_policy`. Ini sesuai pendekatan tabel internal server-only/default-deny dan bukan temuan WARN/ERROR; namun audit ini **tidak membuktikan bahwa semua endpoint aplikasi aman dari kerentanan lain**.

Pemeriksaan ini hanya membaca metadata keamanan; **tidak mengubah** project Supabase staging maupun project produksi lama.

## QA browser staging — belum dibuktikan manual

1. Buka Vercel Preview branch terbaru; login admin umum lalu admin akademik dengan kredensial staging. Setelah upgrade, ulang verifikasi password akademik sekali untuk menerbitkan cookie format v2.
2. Verifikasi bahwa hanya admin biasa tidak dapat melihat report/arsip siswa.
3. Buka sesi browser admin **terpisah** dan login admin pada masing-masing sesi; token berbeda. Dengan alat developer pada profil uji saja, coba pasangan cookie tidak cocok, tanpa menuliskan cookie mentah ke issue/log/screenshot. Endpoint wajib mengembalikan `401 ACADEMIC_UNAUTHORIZED`, lalu kembali ke form password akademik tanpa menampilkan data.
4. Tes login konselor fiktif, edit/ajukan report miliknya; pastikan konselor tidak dapat membuka menu verifikasi admin atau ekspor laporan siswa.
5. Kembali ke admin akademik dengan pasangan sesi sah, pastikan unduh draf PDF/Excel berstatus DRAF INTERNAL dan tidak ada penerbitan ke orang tua.
6. Jangan gunakan anak nyata atau credential produksi dalam QA. Perhatikan bahwa sesi admin dan akademik **masih password-peran bersama**, bukan identitas staf individual untuk audit pengesahan.

## Batas rilis

M-040 **PASS uji otomatis dan audit katalog staging read-only**. **E2E browser login/izin dengan sesi nyata tetap PENDING**. Persetujuan kebijakan akademik, identitas admin individual untuk audit, visual Microsoft Excel Print Preview panjang, dan tata cara penandatanganan tetap blocker sebelum persetujuan produksi/penerbitan.

**Tidak merge ke main, tidak deploy Production, tidak menulis data staging/produksi, tidak mengaktifkan akses orang tua, dan desain laporan awal dipertahankan.**
