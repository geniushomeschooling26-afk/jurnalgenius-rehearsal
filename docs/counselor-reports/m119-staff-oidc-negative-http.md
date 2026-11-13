# M-119 — HTTP callback OIDC: JWT invalid, direktori staf dan replay serentak

**8 November 2026.** Baseline dibuktikan oleh output PowerShell pengguna:
- M-118 **5/5 PASS**;
- M-117 **8/8 PASS**;
- `npm run qa:offline` **169/169 PASS**;
- `npm run build` **PASS**, 123 modul Vite.

**Baseline M-118 bukan bukti PASS M-119.** Tidak ada perubahan fitur aktif ataupun SQL database sekolah.

## Cakupan M-119

`tests/m119-staff-oidc-negative-http.test.mjs` menambah **8 tes** untuk jalur nyata `startPreviewStaffOidc` → `callbackPreviewStaffOidc` menggunakan RSA-2048, token RS256 buatan sendiri, dan mock IdP, pembatas request, direktori dan penyimpanan atomik di memori.

1. Kontrol positif: JWT dengan signature, nonce, issuer, audience, serta staf aktif yang benar menghasilkan **satu** sesi cookie host-only setelah callback.
2. Token ditukar issuer, audience atau nonce: **401**, tidak ada lookup direktori dan tidak ada sesi.
3. Signature diubah, key ID tak dipin, atau header algoritma `none`: **401**, tidak ada sesi.
4. Token kedaluwarsa, `iat` di masa depan, atau `nbf` di masa depan: **401**, tidak ada sesi.
5. Klaim `role` dan `email` di JWT tidak dipercaya sebagai hak akses; direktori auditor, nonaktif, atau subject mismatch selalu ditolak.
6. Respons token yang hilang ID token, salah MIME, HTTP 500, terlalu besar, atau redirect: ditolak sebelum direktori dan sesi.
7. Dua callback serentak dengan state/cookie sama: bukti attempt sekali-habis, satu token exchange, satu penerbitan sesi, satu hasil callback ditolak.
8. Tes tetap offline; mode OIDC masih gated dan seluruh 10+14 pengaman rilis tetap tertutup.

Ini adalah perluasan cakupan uji, **bukan** klaim bahwa integrasi IdP riil, MFA, RPC staf Supabase, browser E2E atau migrasi sudah aman/selesai.

## Verifikasi berikut

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD

node --test tests/m119-staff-oidc-negative-http.test.mjs
node --test tests/m118-staff-oidc-rate-failclosed.test.mjs
node --test tests/m117-staff-oidc-preview-routes.test.mjs
npm run qa:offline
npm run build
```

**Verifikasi runtime pengguna (8 November 2026): PASS.** M-119 **8/8**, M-118 **5/5**, M-117 **8/8**, QA offline **177/177 PASS** (0 FAIL/0 SKIP), dan build Vite **PASS** (123 modul). Log `rate_limit_degraded` adalah hasil penyuntikan kegagalan sintetis yang diharapkan. Pengujian tersebut bukan bukti PostgREST/IdP/Supabase staging sebenarnya; perluasan lintas-handler setelahnya tercatat pada M-120.

**Production tetap BLOCKED**. PR #3 tetap Draft, 10 M-095 source writer serta 14 M-090 archive gate `false`. Jangan aktifkan `JG_STAFF_OIDC_MODE`, staf login, admin master preview cutover atau arsip laporan. Jangan merge/deploy Production, menggunakan kredensial nyata, menulis ke Supabase sekolah, mengubah blanko laporan atau menerbitkan laporan orang tua.
