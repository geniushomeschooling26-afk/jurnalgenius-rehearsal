# M-048 — Kontrak otorisasi endpoint akademik per-staf (CI-only, nonaktif)

**Tanggal:** 26 Oktober 2026. **Status:** fondasi + pengujian terisolasi, bukan aktivasi login individual. **Branch:** `feat/counselor-report-foundation`, PR #3 tetap **DRAFT**.

## Tujuan dan batas

M-043–M-047 menyiapkan verifikasi OIDC, transaksi PKCE, penyimpanan atomic callback, pertukaran token, dan sesi individual per staf yang dapat dicabut. M-048 membuat **guard otorisasi per-endpoint** untuk masa depan dengan identitas staf aktif tersebut. Guard baru **tidak diimpor oleh endpoint aktif**. Tidak ada perubahan login password bersama, migrasi/penulisan Supabase staging atau Production, akun staf nyata, serta tidak ada penerbitan laporan resmi. Desain PDF/Excel blanko asli tetap.

## Kode baru

`server/api/_lib/staffAcademicEndpointGuard.js`:

1. Memetakan **path aktual dan HTTP method secara ketat**. Bukan menerima kode operasi, role, atau target tabel dari JSON/query/browser. Path dinamis harus berisi UUID valid, path yang diberi URL encoding/normalisasi aneh ditolak. Login lama, layanan konselor, logout, dan endpoint yang tidak dipetakan tidak dapat melewati guard ini.
2. Menggunakan `resolveStaffSession(req,{store,requiredRole:null})` M-047 untuk membaca identitas dan status/role **terkini di database**, bukan claim JWT user-editable, cookie berisi role atau login bersama. Staf nonaktif/sesi dicabut/kedaluwarsa ditolak. Error store gagal tertutup.
3. Hanya menerima `expectedOrigin` **yang dipin dalam konfigurasi server** (harus origin HTTPS valid), tidak pernah membangun origin dari header `Host` atau `X-Forwarded-Proto`. Operasi tulis **wajib** membawa `Origin` yang persis cocok. `Sec-Fetch-Site` membatasi permintaan browser agar `cross-site`/`same-site` ditolak; GET tanpa `Origin` hanya boleh berasal dari `same-origin` atau navigasi langsung `none`. Request tidak jelas ditolak.
4. Semua operasi mengubah data (POST/PUT) **wajib** menyertakan token CSRF `X-JG-Staff-CSRF` 43 karakter. Token terikat ke bearer sesi individual melalui HMAC-SHA256 domain-separated di `staffIndividualSession.js` dengan **secret khusus CSRF** (minimal 32 karakter); verifikasi perbandingan konstan-waktu. Token **tidak** bisa berasal dari JSON/query/cookie client dan harus diterbitkan setelah sesi staf admin terverifikasi melalui `mintAcademicStaffCsrfToken()`. Belum ada endpoint HTTP bootstrap di M-048, dan jangan pernah mengirim token tersebut ke origin lain atau mencatatnya di log. Mengganti sesi atau CSRF secret membatalkan token lama.
5. Operasi tulis hanya mengizinkan JSON object dengan `Content-Type: application/json`, memeriksa ukuran request (maks 4–16 KiB menurut route), dan menolak form/array. Pembatasan `rateLimiter` **wajib disediakan** per endpoint dan tidak boleh degradasi; tanpa limiter permintaan ditolak. Lingkungan QA menyuntikkan limiter fiktif; ini **bukan** pengujian realisasi redis/rate limiter produksi.
6. Menetapkan response `Cache-Control:no-store, private`, `X-Content-Type-Options:nosniff`, `Cross-Origin-Resource-Policy:same-origin` dan `Referrer-Policy:no-referrer`. Handler tidak membocorkan identifier staf/token dalam pesan error.

### Matriks akses prototipe

| Endpoint akademik | Method | Admin Akademik | Auditor |
|---|---|---|---|
| `/api/admin/student-report-preview` | GET | Diperbolehkan | Baca terbatas |
| `/api/admin/report-draft-archives` | GET | Diperbolehkan | Baca terbatas |
| `/api/admin/report-draft-archives` | POST | Diperbolehkan + CSRF | Ditolak |
| `/api/admin/report-draft-archives/:uuid/export` | GET | Diperbolehkan | Ditolak |
| `/api/admin/counselor-reports/:uuid/review` | POST | Diperbolehkan + CSRF | Ditolak |
| `/api/admin/student-profiles/:uuid` | GET/PUT | Diperbolehkan (PUT + CSRF) | Ditolak |
| `/api/admin/student-attitudes` | GET/PUT | Diperbolehkan (PUT + CSRF) | Ditolak |

**Baca terbatas di sini adalah kebijakan prototipe, belum pemberian akses nyata kepada auditor.** Sebelum aktivasi, sekolah wajib menyetujui minimisasi data pribadi dan perincian hak Auditor, serta uji bahwa akses lintas siswa/kelas ditolak. Hak Admin bukan hak menerbitkan/publikasi rapor.

## Pengujian

- `tests/staff-academic-endpoint-guard.test.mjs`: matriks seluruh kombinasi method/route/role, CSRF berbasis sesi, dua cookie berbeda, role palsu, revocation/nonaktif, origin palsu/absen, `Sec-Fetch-Site` cross-site, CSRF kosong/berubah, path liar, method `HEAD/DELETE/OPTIONS/PATCH`, content type/form/bentuk body/ukuran invalid, DB error, limiter error/degraded dan **kontrak bahwa guard belum terhubung ke endpoint lama**.
- `tests/postgrest-staff-academic-guard.test.mjs`: memakai PostgreSQL dan PostgREST **ephemeral nyata** serta RPC/session dari M-047, hanya pada localhost CI. Admin dan auditor fiktif memiliki cookie/sesi yang terpisah; Admin dapat melewati pemeriksaan POST+CSRF, Auditor boleh preview/list tetapi **tidak** boleh export atau write; logout mencabut sesi admin tanpa mengganggu auditor. Tidak ada data sekolah asli.
- `.github/workflows/counselor-security.yml` mempertahankan tes PostgreSQL/PostgREST M-042/M-045/M-047, regresi autentikasi, export PDF/Excel original, dan tes UI/build lama.

## Aktivasi yang **belum** boleh dilakukan

**Guard ini tidak melakukan pemeriksaan hak objek (BOLA/IDOR) dan belum menjamin transaksi tulis aman dari race revokasi.** Sebelum mengubah route aktif:

1. Pilih IdP/MFA dan daftarkan staf individual secara resmi; sediakan direktori staf otoritatif dan database sesi yang telah melalui review migrasi produksi, bukan fixture CI.
2. Tambahkan endpoint login/callback/logout/CSRF bootstrap khusus staf dengan proteksi `Origin`, `Sec-Fetch-*`, pembatasan request dan secret yang dikelola aman. Tetapkan `expectedOrigin` dari konfigurasi server yang dipin per lingkungan, bukan header permintaan.
3. Migrasikan **setiap** route satu per satu dari password bersama dengan flag rollout eksplisit dan rollback yang disetujui. Jangan menggabungkan identitas staf dengan cookie admin bersama tanpa desain sesi terverifikasi.
4. Terapkan izin **per siswa/per laporan** di lapisan database, tidak cukup dengan role global; lakukan recheck staf aktif dan audit wajib **di transaksi yang sama** sebelum setiap perubahan akademik. Jaga urutan authorize → object scope → mutate → append-only audit → commit.
5. Reviu ulang akses Auditor yang terbatas sesuai persetujuan sekolah, minimisasi kolom data siswa, masking log, anti-exfiltration download, CORS, limitasi rate dan kuota export. Uji perangkat/browser nyata, browser login dua akun, CSRF lintas subdomain, expiries dan akun dicabut.
6. Jaga PR tetap Draft dan **laporan orang tua tetap DRAF INTERNAL** sampai pengujian format, keamanan dan persetujuan akademik lengkap.

**Sumber praktik:** OWASP CSRF Prevention Cheat Sheet, OWASP Fetch Metadata Guidance, dan dokumentasi PostgreSQL RLS. Tidak ada klaim bahwa modul prototipe ini sudah diuji dengan staf asli atau terhubung ke aplikasi sekolah.

**Ruang lingkup perubahan:** hanya source code + tes serta dokumen; tidak menyentuh database Supabase staging/Production, migrasi, akun staf asli, merge ke main, Production deployment, atau format blanko laporan.
