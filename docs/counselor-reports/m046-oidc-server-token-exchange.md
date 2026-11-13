# M-046 — Pertukaran authorization code OIDC server-side, verifikasi token & staf aktif

**Tanggal:** 26 Oktober 2026. **Cakupan:** kode nonaktif dan regresi sintetis di branch `feat/counselor-report-foundation`. **Status:** pengujian otomatis; bukan login staf individual yang siap digunakan.

## Yang berubah

- `server/api/_lib/staffOidcAuthorizationFlow.js` (penguatan M-044) sekarang menandai hasil `consumeStaffOidcCallback()` sebagai **bukti sekali-pakai** yang tidak bisa direkayasa dengan objek JSON biasa. Fungsi `takeStaffOidcExchangeProof()` menghabiskan izin pertukaran **sebelum** pemeriksaan konfigurasi, koneksi internet dan identitas; hasil gagal harus memulai login OIDC baru, bukan melakukan retry dengan bukti lama.
- `server/api/_lib/staffOidcTokenExchange.js` menyediakan `exchangeAndResolveStaffOidc()`, **belum dipakai route login**. Hanya kode callback yang sudah diambil secara atomik (M-045) yang dapat diteruskan.
- Token endpoint **dipin dari konfigurasi server** dengan HTTPS dan host/origin identik dengan issuer. Tidak boleh memiliki userinfo, query, fragment, atau root-only path. Versi fondasi ini sengaja menolak provider yang endpoint tokennya berbeda origin; mendukung penyedia semacam itu kelak memerlukan review allowlist metadata yang independen dan eksplisit.
- Mengirim `POST` `application/x-www-form-urlencoded` dengan `grant_type=authorization_code`, `code`, `redirect_uri` yang telah dipin, `client_id`, dan `code_verifier` yang tersimpan di server. **Tidak ada kode/verifier di URL atau log**. Gunakan `redirect:error`, `cache:no-store`, `credentials:omit` dan timeout 5 detik. Belum mendukung `client_secret_basic`/autentikasi confidential client; aktivasi memerlukan pilihan provider dan client registration yang sesuai.
- Respons token harus HTTP 200 dengan `Content-Type: application/json`. Payload dibaca lewat stream maksimal **32 KiB**, bukan diterima tanpa batas. OIDC `id_token`, `access_token` dan `token_type=Bearer` wajib; token yang gagal validasi ditolak dengan error generik. **Access token, refresh token, raw ID token, dan verifier tidak ditampilkan ke klien atau dikembalikan kepada pemanggil.**
- ID token harus lulus `verifyStaffIdToken()` M-043: **tanda tangan RSA/RS256 menggunakan JWKS publik terpercaya, issuer, audience, nonce, exp/iat/nbf**, dan identifier opaque. Hak Admin Akademik **hanya** berasal dari pencocokan `resolveActiveStaffIdentity()` pada daftar staf aktif server-side. Klaim `role`, `email` atau `user_metadata` dalam token **bukan sumber otorisasi**.
- Jika token/identitas gagal, lookup staf nonaktif/gagal, endpoint token salah, server offline, timeout atau respons malformed, operasi **fail closed**. Fungsi hanya mengembalikan objek frozen berisi ID staf, role sah, dan kunci subjek opaque — **tidak membuat sesi/cookie**.

## Pengujian

`tests/staff-oidc-token-exchange.test.mjs` wajib dijalankan oleh workflow CI, bersama regresi M-001–M-045. Tes membangkitkan kunci RSA 2048-bit **fiktif** di runner Node, membuat ID token bertanda tangan, dan menyuntikkan `fetch` pengganti **tanpa akses ke layanan eksternal**.

| Kasus | Harapan |
|---|---|
| Authorization code + PKCE dikirim ke token endpoint yang dipin | Ya; POST, tidak ada redirect |
| Token RS256 valid dan akun akademik aktif | Hanya staf terverifikasi yang dikembalikan |
| Callback M-044 yang tidak pernah dikonsumsi | Ditolak sebelum network request |
| 6 pemanggil paralel memakai bukti callback yang sama | Hanya satu mengeksekusi HTTP |
| Endpoint HTTP, origin berbeda, URL ber-query/fragment, redirect provider | Ditolak |
| Nonce, issuer, audience, exp, signature/JWKS atau sub salah | Ditolak |
| Role hanya dari token/email, staf nonaktif, auditor, lookup error | Ditolak |
| HTTP error, respons HTML, JSON tak valid, >32 KiB, respons tanpa ID token | Ditolak |
| Tidak ada pemanggilan dari handler login/privat yang ada | Terjaga |

**Tidak ada koneksi ke provider OIDC sungguhan.** Tes `fetch` simulasi menguji logika pertukaran dan validasi kriptografi; pengujian protokol provider, registrasi client, browser callback, timeout jaringan nyata, dan audit sesi belum dilakukan.

## Gerbang aktivasi yang belum diselesaikan

1. Pilih penyedia OIDC dengan MFA sesuai sekolah; daftar issuer, discovery JWKS, token endpoint, auth endpoint, client type, redirect URI tetap dan mekanisme rotasi kunci melalui konfigurasi yang disetujui (bukan input browser).
2. Integrasikan **server-side authorization code exchange** ini ke callback nyata setelah validasi hostname, CSRF state, cookie, TLS, batas akses dan transaksi DB atomik M-045. Pilih **public PKCE atau confidential-client authentication** sesuai kewajiban provider, tanpa fallback diam-diam.
3. Buat direktori staf individual dengan persetujuan pengelola, status aktif/revokasi, pemberian role dan MFA. Aktivasi tetap diblokir selama database staf M-042 hanya berupa prototipe.
4. Terbitkan cookie sesi staf dengan expiry/revocation, validasi role setiap permintaan, andalkan audit DB yang **atomik dengan setiap penulisan akademik**. Token hasil OIDC tidak boleh langsung memberikan akses lama melalui password bersama.
5. Tambahkan QA browser dengan akun tes, uji replay, rotasi JWKS, IdP error, login dua browser, logout, staf dinonaktifkan, serta verifikasi akses auditor dan persetujuan rilis.
6. Tentukan retensi log dan kebijakan publikasi raport. Jangan menerbitkan rapor resmi atau mengubah blanko awal.

Rujukan protokol: [RFC 9700 OAuth 2.0 Security BCP](https://www.rfc-editor.org/rfc/rfc9700), [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html), dan [RFC 7636 PKCE](https://www.rfc-editor.org/rfc/rfc7636).

**Pembatasan PR:** Tetap DRAFT. Tidak ada migrasi/penulisan Supabase staging atau Production, tidak membuat akun staf nyata, tidak mengubah login aktif, tidak menggabungkan ke main, tidak deploy Production, dan desain awal laporan PDF/Excel tidak diubah.
