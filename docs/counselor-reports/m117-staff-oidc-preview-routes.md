# M-117 — Jalur login dan logout OIDC Staf Individual, Preview-only, tidak aktif

**8 November 2026.** Bukti pengguna untuk M-116: **156/156 QA offline PASS** dan `npm run build` **PASS** (123 modul). M-113 Docker HTTP 105/105 tetap baseline sebelumnya.

## Endpoint aplikasi yang sudah dipasang dalam kode

- `GET /api/admin/staff-oidc/start`: wajib Origin/Host same-origin Preview, rate-limit fail-closed, memanggil M-044 OIDC authorization-code + PKCE S256, nonce dan state acak, menyimpan attempt satu-pakai atomik, lalu 302 hanya ke endpoint Authorization IdP yang dipin di server. Cookie binding `jg_staff_oidc_attempt` = `Secure; HttpOnly; SameSite=Lax; Max-Age=300`.
- `GET /api/admin/staff-oidc/callback?state=...&code=...`: menerima navigasi top-level IdP (bisa cross-site, tidak disyaratkan header Origin), tapi **Host** harus sesuai origin Preview pin, state tepat, cookie binding tunggal, attempt sekali-habis, PKCE, dan nonce/JWT tanda tangan RS256 diverifikasi oleh M-043/M-046 terhadap issuer, client ID dan JWKS yang **dipin hanya di server**. Staf wajib ada di direktori aktif dengan role `academic_admin` melalui RPC khusus dan barulah M-047 menerbitkan bearer acak cookie host-only yang 1 jam; raw access/ID token tidak dikembalikan. Setelah sukses 303 ke `/admin`, bukan redirect browser pilihan. Kegagalan menghapus cookie attempt dan tidak menerbitkan sesi.
- `POST /api/admin/staff-oidc/logout`: origin+Fetch Metadata same-origin, CSRF HMAC yang terikat sesi, pembatasan request, pencabutan sesi database dulu, baru sukses 200 dan menghapus cookie. Jika DB unavailable, tetap hapus cookie browser tetapi **503 bukan klaim revoked**.
- Ketiganya **503 kecuali** operator nanti secara eksplisit menetapkan `JG_STAFF_OIDC_MODE=preview` bersama `VERCEL_ENV=preview`, host Supabase Preview yang dipin, asal app HTTPS yang dipin, issuer/authorization/token endpoint HTTPS satu-origin, client ID, JWKS server dan secret CSRF yang aman. Tidak ada fallback ke admin-password bersama, tidak ada peran dari token yang dipercaya sebagai izin sekolah.

## Batasan dan keputusan wajib

**JANGAN aktifkan `JG_STAFF_OIDC_MODE`, `JG_STAFF_MASTER_CUTOVER` atau `VITE_JG_STAFF_MASTER_UI_MODE` saat ini.** Provider OIDC nyata, pendaftaran client/redirect, MFA sekolah, pengelolaan rotasi JWKS/secret dan direktori staf harus disetujui. RPC `m045_*`, `m047_*`, `m117_lookup_active_staff_by_oidc_subject` masih test-only atau belum ada dan harus dirancang ulang untuk database private serta release-safe, bukan memindahkan fixture ke Supabase sekolah. Autentikasi individual masih belum end-to-end karena GET /admin session lama dan layanan laporan lain belum dialihkan; login staf baru bukan pengganti semua login.

Batas: kode hanya di branch fitur, **tidak** ada migrasi, deployment, penulisan data sekolah, perubahan PDF/Excel, atau verifikasi baru konselor submitted. Fungsi OIDC sendiri tidak dipakai untuk hak per siswa, arsip laporan atau publikasi. Seluruh penulisan akademik tetap terblokir sampai izin per objek, audit dan koordinasi atomik disetujui.

**Pengujian M-117:** 8 tes offline dengan OIDC JWT RS256 benar-benar ditandatangani RSA 2048 di memori, PKCE/state/cookie, one-time token exchange, CSRF logout, kegagalan DB, dan UUID empat kelompok ditolak sebelum sesi. Pemilik sudah mengirim bukti runtime **8/8 M-117**, **164/164 QA offline**, dan `npm run build` **PASS** (123 modul). Penguatan rate limiter lanjutan dicatat terpisah pada M-118; bukan bagian dari hasil PASS M-117. Docker baseline M-113 **105/105**, tidak ada tes Docker baru pada milestone ini.

**Production tetap BLOCKED**, 10 M-095 source writer dan 14 M-090 archive release gate false; PR #3 Draft. Versi ini bukan aktivasi provider/akun nyata.
