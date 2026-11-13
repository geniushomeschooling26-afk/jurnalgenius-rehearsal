# M-044 — OIDC authorization-code transaction: PKCE S256, state, nonce & one-time consume

**Tanggal:** 26 Oktober 2026. **Ruang lingkup:** modul server-side nonaktif + tes fiktif GitHub Actions pada branch `feat/counselor-report-foundation`. PR #3 tetap DRAFT. **Bukan aktivasi login individual.**

## Hasil implementasi

`server/api/_lib/staffOidcAuthorizationFlow.js` menambahkan dua fungsi asynchronous yang **belum digunakan oleh route mana pun**:

1. `startStaffOidcAuthorization({config,store,nowMs})`: menerima **metadata issuer yang dikonfigurasi di server, bukan browser**, dengan `issuer` HTTPS, `authorizationEndpoint` HTTPS berorigin sama, `clientId` yang disetujui dan `redirectUri` HTTPS tetap. Menghasilkan **state**, **nonce**, **PKCE code verifier** dengan entropy 256-bit terpisah dan **S256 code challenge** sesuai RFC 7636. Authorization URL menggunakan `response_type=code`, `scope=openid`, `code_challenge_method=S256` serta `state`, `nonce`, `redirect_uri`. Nilai `code_verifier` **tidak dikirim ke authorization URL/browser**. 
2. `consumeStaffOidcCallback({config,store,callback,browserBinding,nowMs})`: memerlukan callback `state` + authorization `code` dan cookie binding browser yang cocok. Verifikasi keduanya menggunakan **digest dengan domain terpisah** melalui operasi store yang **atomik sekali pakai**. Memeriksa ulang issuer/client/redirect yang dipin, nonce/verifier, batas waktu dan expiry. Setelah satu kali konsumsi, menghasilkan data untuk **future server-to-server code exchange**: `code`, `codeVerifier`, `expectedNonce`, `issuer`, `clientId`, `redirectUri`, dan instruksi menghapus cookie binding. Fungsi **tidak menukar kode**, tidak menerima ID token dari browser dan tidak menerbitkan sesi staf.

`STAFF_OIDC_ATTEMPT_TTL_MS` = **5 menit**. Cookie opaque `jg_staff_oidc_attempt` memakai `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=300` (Lax dibutuhkan untuk navigasi callback top-level dari penyedia identitas). Hanya digest dari `state` dan cookie browser berada di record penyimpanan; **code verifier dan nonce harus disimpan secara privat oleh server**. Jangan mencatat atau memasukkan nilainya ke browser, URL tambahan, GitHub log, localStorage atau telemetry.

## Kontrak mandatory untuk adapter penyimpanan

Tidak tersedia adapter database di M-044. **Tanpa adapter yang terpasang, kedua fungsi menolak alur login.** Adapter yang akan dibuat pada tahap terpisah wajib menyediakan:

- `createIfAbsent(record): Promise<true>`: atomically persist `stateDigest`, `bindingDigest`, `nonce`, `codeVerifier`, `issuer`, `clientId`, `redirectUri`, `createdAt`, `expiresAt`. Ditolak jika sudah ada; TTL maksimum 5 menit; tidak dapat dibaca browser.
- `consumeOnce({stateDigest,bindingDigest,nowMs}): Promise<record|null>`: satu operasi atomik DB yang **menghapus** transaksi yang cocok dan mengembalikan data sekali saja (contoh SQL `DELETE ... WHERE state_digest=$1 AND binding_digest=$2 RETURNING ...`; validasi expiry sebelum menghasilkan izin). **Tidak boleh** melakukan `SELECT` lalu `DELETE` terpisah. Dua callback konkuren tidak boleh sama-sama berhasil.
- Store harus membatasi volume, enkripsi/privasi at-rest, masa simpan pendek, pengecekan nonce dan *failed attempts*, serta tidak memancarkan verifier/nonce di exception/log.
- Semua kesalahan penyimpanan wajib **fail closed**; jika callback tidak sah, jangan mengganti ke metode login password bersama secara otomatis atau membuat sesi staf.

## Callback lengkap yang MASIH BELUM diimplementasikan

Di masa mendatang route callback hanya bisa dibuat setelah penyedia OIDC, cookie host, metadata issuer/token endpoint, client registration, rate limiting, state/PKCE replay store dan protokol onboarding disetujui.

1. Validasi host, callback URL, origin/issuer, HTTP method yang sesuai. Baca browser binding dari cookie HttpOnly dan `state` dari callback, lalu `consumeStaffOidcCallback()`. Hapus cookie pada sukses/gagal.
2. Tukarkan **authorization code di server** ke endpoint token yang **dipin dari metadata issuer terpercaya** dengan `code_verifier` dan `redirect_uri` sama. Jangan mengikuti redirect ke hostname yang tak dipercaya. Transaksi callback sudah digunakan sekali walaupun token exchange gagal.
3. Validasi ID token bertanda tangan dengan `verifyStaffIdToken()` dari M-043, dengan `expectedNonce` yang tepat; perhatikan juga `iss`, `aud`, `azp`, `exp` dan kebijakan `auth_time`.
4. Cocokkan subjek tervalidasi dengan akun staf individual yang **aktif** dan berhak dari direktori internal. Jangan menafsirkan email, nama ataupun klaim role yang bisa diedit sebagai hak akademik.
5. Terbitkan sesi baru per-staf dengan revokasi dan kedaluwarsa, audit login dan perubahan role, serta buat DB audit **atomik** bersama setiap mutasi laporan. Ini diperlukan sebelum menjalankan alur penerbitan/pengiriman orang tua.
6. Uji browser nyata dengan dua tab, dua profil, callback duplikat, kode salah/expired, timeout, gangguan jaringan, staf nonaktif, dan logout; lakukan pemeriksaan ulang peran saat operasi sensitif.

## Pengujian M-044

`tests/staff-oidc-authorization-flow.test.mjs` berisi tes berbasis **memory adapter dummy** (hanya di Node CI): S256 challenge, entropy random, cookie Secure/HttpOnly/Lax, callback yang benar, replay paralel 3 permintaan (maksimal satu sukses), pertukaran cookie antarprofil, state salah, issuer/client/redirect mismatch, 5 menit TTL, browser binding salah/kosong, malformed authorization code, provider error, kegagalan adapter, serta source contract agar login admin, konselor, arsip dan verifikasi akademik **tetap memakai jalur M-043 sebelumnya**. **Tes ini bukan bukti bahwa adapter database durable atau login OIDC produksi sudah bekerja.**

CI memasukkan tes ke `.github/workflows/counselor-security.yml` tanpa menghapus regresi laporan lama, pengujian PDF/Excel, atau PostgreSQL/PostgREST terisolasi M-042.

**Referensi standar:** [RFC 7636 PKCE](https://www.rfc-editor.org/rfc/rfc7636), [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html), [RFC 9700 OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700).

## Pembatasan rilis

Tidak ada penambahan endpoint login, tidak ada penulisan Supabase staging/Production, tidak ada migrasi, tidak ada login staf baru atau akun fiktif produksi, tidak ada merge, tidak ada Production deployment, dan **tidak ada penerbitan laporan resmi**. Desain blanko PDF/Excel awal tetap.
