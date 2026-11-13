# M-045 — Atomic one-time OIDC login attempt store (CI-only)

**Tanggal:** 26 Oktober 2026. **Target:** PR #3 DRAFT, branch `feat/counselor-report-foundation`. **Batas:** Tidak ada Supabase staging/Production migration, akun staf, login baru, release orang tua, atau perubahan visual laporan.

## Ringkasan

M-044 telah menyiapkan `startStaffOidcAuthorization()` dan `consumeStaffOidcCallback()` dengan kontrak `store.createIfAbsent()` dan `store.consumeOnce()`, tetapi pengujian sebelumnya hanya menggunakan memory adapter. **M-045 menambahkan implementasi nyata pada PostgreSQL + PostgREST yang berjalan di runner GitHub Actions yang sementara**, termasuk race test sungguhan dengan 12 callback paralel terhadap satu transaksi.

### Tiga berkas implementasi

- `tests/fixtures/m045-oidc-atomic-store.sql` — file SQL **fixture CI (bukan migrasi Supabase)**. Membuat `public.m045_oidc_attempts` dengan RLS aktif, revoke hak browser `anon`/`authenticated`, grant hanya `service_role` SELECT/INSERT/DELETE, **tanpa UPDATE**. Ini memakai schema `public` khusus pada PostgREST ephemeral agar fungsi RPC dapat diuji melalui endpoint default; **jangan menyalin skema ini begitu saja ke Supabase staging atau Production**.
- `public.m045_create_staff_oidc_attempt(p_record jsonb)` adalah SECURITY INVOKER dengan EXECUTE hanya `service_role`; mewajibkan tepat sembilan field pada whitelist, SHA-256 state/binding digest, nonce+PKCE verifier 43 karakter, HTTPS issuer+redirect, `createdAt` dan `expiresAt` tepat selisih 300 detik, serta jam server pada selisih tidak lebih dari 60 detik. Menggunakan `INSERT ... ON CONFLICT DO NOTHING RETURNING true`; state lama **tidak pernah diganti**.
- `public.m045_consume_staff_oidc_attempt(p_state_digest,p_binding_digest)` adalah SECURITY INVOKER dan EXECUTE hanya `service_role`; melakukan **satu DELETE ... WHERE state+binding cocok RETURNING** dan baru mengeluarkan nonce/verifier bila belum expired menurut jam database. Dua transaksi yang bersaing tidak bisa sama-sama menghapus baris tersebut. State salah atau binding salah tidak menghapus percobaan yang sah.
- `server/api/_lib/staffOidcAttemptStore.js` — adapter Node server-only yang menjalankan RPC via `supabaseRest` (atau transport `rest` yang disuntikkan dalam CI), validasi struktur/tipe input/output dan gagal tertutup jika ada network error, respons malformed atau RPC belum tersedia. Modul ini **belum digunakan oleh route login mana pun**; pada Vercel Preview saat ini SQL-nya belum ada dan fitur individual tetap nonaktif.

### Bukti QA di CI

`tests/m045-oidc-store-smoke.sql` memakai transaksi uji yang di-ROLLBACK untuk memverifikasi izin RLS dan fungsi, simpan berhasil, simpan identik menghasilkan false, binding salah tidak mengambil transaksi, consume tepat sekali, input stale dan field tambahan ditolak.

`tests/postgrest-oidc-atomic-store.test.mjs` berjalan pada **PostgREST nyata dan PostgreSQL sementara**. Tes memakai service-role JWT **yang hanya dibuat untuk CI**, tidak bisa mengakses Supabase/Vercel: penyimpanan callback PKCE M-044 yang sah, pengulangan callback ditolak, **12 callback bersamaan tepat satu berhasil**, browser binding salah tidak menghabiskan percobaan benar, insert identik tidak mengganti nonce/verifier, dan RPC tidak dapat dipanggil anon.

Workflow `.github/workflows/counselor-security.yml` menjalankan fixture dan SQL smoke sebelum PostgREST, lalu tes Node HTTP pada job `database-constraints`. Semua tes PDF/Excel, counselor, keamanan akun lama dan audit M-042 tetap dijalankan pada kedua job.

**CI implementasi 2/2 PASS:** https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40301465200

## Hal yang sengaja belum aktif

**Ini bukan service autentikasi operasional yang siap untuk sekolah.** Syarat sebelum penggunaan nyata:

1. Pengelola sekolah memilih identity provider OIDC dan kebijakan MFA/provisioning staf; server melengkapi code exchange dan ID-token verification M-043 serta callback handler yang aman, tanpa pengambilan token dari browser.
2. Review desain migrasi ke **schema private tidak terekspos** pada staging, dengan RPC invoker grants server-only; uji setelah disetujui. File fixture SQL M-045 tidak boleh dianggap migrasi produksi.
3. Strategi **purge** percobaan yang sudah kedaluwarsa/ditinggalkan secara periodik. Expiry berlaku saat consume, tetapi **baris yang tak pernah dikonsumsi belum dihapus otomatis** oleh M-045.
4. Review penyimpanan code verifier dan nonce di database — kontrol akses, backup, enkripsi at-rest dan kebijakan logging/redaction. Jangan menyimpan bearer token, browser binding mentah, password atau kredensial autentikasi dalam log.
5. Audit browser nyata, availability store, rate limiting, secure cookie cross-site callback, clock skew, SSRF/redirect token endpoint, revokasi sesi staf, penonaktifan akun, respons retry jaringan, dan keselarasan audit transaksi akademik.
6. Validasi bersama admin akademik sebelum implementasi penerbitan raport kepada orang tua.

**Batas keselamatan:** tidak ada perubahan tabel sekolah atau penulisan data Supabase staging/Production; tidak ada migrasi, deploy Production, pengubahan blanko laporan, pembaruan akun admin, penggabungan PR, atau pelepasan internal DRAF.
