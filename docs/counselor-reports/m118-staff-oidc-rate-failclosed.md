# M-118 — Pembatas request login staf OIDC harus menolak hasil RPC ambigu

**8 November 2026.** Baseline yang diberikan pemilik sebelum M-118: M-117 **8/8**, keseluruhan **164/164 QA offline PASS**, dan `npm run build` **PASS** (123 modul). Baseline ini **bukan** bukti M-118 telah dieksekusi.

## Temuan

`server/api/_lib/rateLimit.js` sebelumnya akan meneruskan request bila respons RPC pembatas rate berhasil tetapi properti `allowed` tidak ada atau bukan boolean. Logika lama hanya menolak `allowed === false`; contoh respons `{}` akibat format SQL berubah atau payload malformed tidak dianggap sebagai kerusakan pengaman. Mode degradasi pada error transport sudah diberi header `X-RateLimit-Degraded`, tetapi tidak menangkap respons HTTP sukses yang bentuknya salah.

## Perbaikan terbatas

- Tambah pilihan `failClosed: true` pada `enforceRateLimit()`: **hanya** `allowed: true` bertipe boolean boleh lolos; `allowed: false` menghasilkan 429 seperti semula; respons kosong/array/null/string/angka atau outage menghasilkan `X-RateLimit-Degraded: 1` dan nilai `false` untuk caller.
- Semua tiga route M-117 (start, callback, logout) wajib memanggil limiter dengan `failClosed: true` sebelum membuat attempt, mengonsumsi state, menukar code, menerbitkan session, atau mencabut sesi.
- Legacy consumers tanpa `failClosed` sengaja tidak berubah pada M-118. Ini bukan pernyataan keamanan bagi route legacy; migrasi mereka memerlukan evaluasi tersendiri.
- Parameter `consumeRateLimitImpl` hanya untuk dependency injection dari kode server/tes Node, bukan input browser atau kontrol dari body/query/header.

## Bukti yang disiapkan

`tests/m118-staff-oidc-rate-failclosed.test.mjs` menambahkan **5** tes Node untuk true/false, seluruh hasil RPC ambigu, error store, ketiga route HTTP ditolak sebelum efek samping, serta penegasan sepuluh writer/empat belas gate rilis tetap false. Tidak ada panggilan IdP/DB nyata.

Jalankan pada branch `feat/counselor-report-foundation`:

```powershell
git pull --ff-only
git rev-parse HEAD
node --test tests/m118-staff-oidc-rate-failclosed.test.mjs
node --test tests/m117-staff-oidc-preview-routes.test.mjs
npm run qa:offline
npm run build
```

**Verifikasi runtime dari output PowerShell pemilik (8 November 2026): PASS.** M-118 **5/5**, M-117 **8/8**, QA offline **169/169** (0 FAIL, 0 SKIP), Vite build **PASS** dengan 123 modul. Log `rate_limit_degraded` tercetak karena tes memang menyuntikkan kegagalan/hasil RPC tak valid; semua assertion lulus. Bukti ini berasal dari eksekusi pengguna, **bukan** inspeksi database/IdP atau GitHub CI. Docker/PostgREST, Supabase staging, browser E2E dan IdP nyata tetap belum diverifikasi pada M-118. Perluasan uji negatif selanjutnya dicatat pada M-119.

**Production tetap BLOCKED.** 10 source writer M-095 dan 14 archive release gate M-090 tetap false, PR #3 Draft. Dilarang mengaktifkan `JG_STAFF_OIDC_MODE` atau melakukan merge, Production deploy, migrasi/penulisan Supabase sekolah, dan penerbitan laporan kepada orang tua. Belum ada penyedia identitas staf terdaftar atau alih sesi semua endpoint, sehingga login OIDC tidak siap digunakan.
