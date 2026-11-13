# M-043 — Fondasi verifikasi identitas staf individual (OIDC, nonaktif)

**26 Oktober 2026 · PR #3 DRAFT · branch `feat/counselor-report-foundation`.**

## Yang dibuat

File baru `server/api/_lib/staffIdentityVerification.js` menyiapkan **verifikasi token identitas OIDC secara offline pada server Node.js**, tanpa ketergantungan paket baru. Fungsi ini belum digunakan endpoint dan **tidak** membuat sesi/login staf. Tujuannya menguji syarat keamanan sebelum penyedia identitas dan prosedur staf diputuskan.

1. `verifyStaffIdToken(idToken,{issuer,audience,jwks,nonce,nowMs})` memvalidasi **tanda tangan RS256** dengan kunci RSA publik minimal 2048-bit yang hanya diambil dari JWKS issuer **terpercaya**. Algoritma lain, `none`, `HS256`, pemilihan kunci `kid` ganda, header kunci dinamis `jku/jwk/x5u/x5c`, dan key material privat ditolak.
2. Validasi mencakup issuer HTTPS yang persis, `aud` penerima aplikasi, `azp` untuk audience jamak, `nonce` acak yang cocok dengan permintaan login, `sub`, `iat`, `exp`, `nbf`, dan masa token yang dibatasi. Token yang kedaluwarsa, salah penerbit, salah aplikasi atau salah nonce ditolak.
3. Identitas yang lolos dikonversi menjadi `providerSubject=oidc:` + SHA-256(`issuer\0sub`): satu opaque key stabil untuk **mencocokkan akun staf**, tanpa menyimpan nama, email, password atau ID token mentah. Objek bukti identitas diberi **brand internal WeakSet** sehingga objek JSON/role dari browser tidak bisa berpura-pura telah diverifikasi.
4. `resolveActiveStaffIdentity(verifiedIdentity,lookupStaff,requiredRole)` **tidak** mengambil role dari ID token, `user_metadata`, email, atau request body. Keputusan peran wajib berasal dari direktori staf server-side tepercaya, dengan `id` UUID valid, `provider_subject` yang cocok, `active=true`, dan role tepat (`academic_admin` atau `academic_auditor`). Kegagalan lookup ditolak (*fail closed*).
5. Semua contoh tes memakai kunci RSA dan subjek **fiktif**. Tidak ada kunci/akun staf yang dibuat di sistem nyata.

## Pengujian

`tests/staff-identity-verification.test.mjs` ditambahkan pada job `security-and-regression` dalam `.github/workflows/counselor-security.yml`, berdampingan dengan regresi autentikasi bersama, konselor, PDF/Excel, dan database sementara M-042.

Tes secara eksplisit meliputi:
- tanda tangan valid, stabilitas subjek per penerbit, serta pergantian `issuer`;
- token diubah, kunci salah, `HS256/none`, header remote JWK, `kid` tidak cocok/duplikat, kunci RSA 1024;
- `aud/azp`, issuer, nonce, subjek, waktu kedaluwarsa, `iat/nbf`, dan waktu autentikasi;
- staf aktif yang berhak, staf nonaktif, role auditor, provider subject berbeda, lookup database gagal, serta objek evidence palsu;
- pemeriksaan source agar kode autentikasi ini **belum dipasang** pada login admin atau endpoint akademik.

## Batasan keamanan — belum aktif

**Ini bukan autentikasi staf individual yang lengkap.** Sebelum integrasi operasional, server perlu:
- Pilih penyedia identitas OIDC (termasuk URL issuer, client ID dan JWKS/discovery HTTPS tepercaya); gunakan **authorization-code flow dengan PKCE**, state CSRF acak, nonce unik, dan exchange kode **server-side**. Jangan terima ID token dari browser sebagai dasar login.
- Kelola `state`, nonce, verifier PKCE, durasi tantangan dan replay prevention dalam sesi singkat yang aman. Aktifkan MFA sesuai kebijakan sekolah.
- Terbitkan cookie staf HttpOnly/Secure/SameSite dengan rotasi dan revokasi per akun, verifikasi ulang status staf aktif **pada setiap operasi sensitif**, serta kelola provisioning/deprovisioning oleh pengelola akademik.
- Persiapkan penyimpanan direktori staf dan audit append-only melalui migrasi **terpisah** setelah persetujuan. Integrasikan event pada transaksi bisnis yang sama; kondisi gagal audit harus menggagalkan tindakan akademik.
- Audit hak verifikasi/ekspor/publikasi terpisah; pemilik identitas tidak otomatis berhak menerbitkan rapor orang tua.
- QA browser staging dengan akun **fiktif** dan izin peran, serta rollback plan. **Jangan membuat/staging/Production migration hanya berdasarkan prototipe**.

**Tidak mengubah password bersama yang berjalan, tidak mengaktifkan akun staf, tidak memutasi Supabase staging/Production, tidak merge ke main, tidak menyentuh blanko PDF/Excel, dan tidak mengaktifkan penerbitan laporan.** PR tetap DRAFT.

**Rujukan standar:** [OpenID Connect Core — ID Token Validation](https://openid.net/specs/openid-connect-core-1_0.html), [RFC 8725 — JWT Best Current Practices](https://www.rfc-editor.org/info/rfc8725/). Kode ini bukan implementasi OAuth/OIDC end-to-end yang telah disertifikasi.
