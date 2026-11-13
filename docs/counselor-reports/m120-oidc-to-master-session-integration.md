# M-120 — Rantai sesi OIDC → bootstrap master staf (offline, tanpa aktivasi)

**8 November 2026.** Baseline yang telah dibuktikan pengguna sebelum patch ini: M-119 **8/8 PASS**, M-118 **5/5 PASS**, M-117 **8/8 PASS**, QA offline keseluruhan **177/177 PASS**, dan `npm run build` **PASS** (123 modul). Angka ini **bukan** hasil uji M-120.

## Gap integrasi yang ditutup secara terbatas

- M-117 menerbitkan cookie `__Host-jg_staff_session` setelah OIDC PKCE dan verifikasi RSA/sesi M-047; M-115 bootstrap master membaca digest cookie tersebut melalui RPC `m112_resolve_staff_session` (tabel M-047 yang sama dalam fixture Docker). Sebelumnya masing-masing handler diuji sendiri, bukan rantai cookie langsung.
- M-120 menambahkan tes offline lintas-handler untuk login → callback → sesi cookie → bootstrap `role/CSRF/epoch` → logout → bootstrap menolak; skenario staf nonaktif, perubahan role dan epoch lama tidak boleh membaca master epoch.
- Saat operator **secara eksplisit** menyalakan kedua switch Preview (OIDC dan master), dua origin aplikasi HARUS persis sama: `JG_STAFF_OIDC_APP_ORIGIN === JG_STAFF_MASTER_ORIGIN`. Kedua entry point menolak konfigurasi mismatched dengan 503 sebelum request IdP atau DB. Ini menghindari kesalahan setup cookie `__Host` lintas host. Mode default tetap mati.
- M-120 tidak membuat atau memigrasikan `m045_*`, `m047_*`, `m112_*`, `m113_*`, atau RPC direktori M-117 ke staging/Production. Seluruh balasan database dan IdP dalam tes dibuat secara lokal.

## Pengujian baru

`tests/m120-oidc-to-master-session-integration.test.mjs` menambahkan **5 tes**:

1. Callback bertanda tangan valid mengeluarkan **satu** cookie; digest yang sama diterima oleh bootstrap M-115 dan mengembalikan hanya role, CSRF, dan epoch.
2. CSRF logout palsu ditolak, logout yang sah mencabut sesi, dan reuse cookie untuk bootstrap ditolak tanpa membaca epoch.
3. Staf nonaktif, role berubah, atau epoch otorisasi naik menolak sesi lama.
4. Mismatch kedua origin, Production, atau Supabase host selain Preview ditolak sebelum efek samping.
5. Fixture M-047/M-112 harus memakai tabel dan auth-epoch yang sama; 10 writer M-095 dan 14 gate M-090 tetap belum disetujui.

Hasil offline ini tidak membuktikan transaksi PostgreSQL sungguhan, browser E2E, kemampuan mengatur IdP sungguhan atau kemampuan menggunakan data sekolah. Bootstrap saat ini masih memanggil tabel epoch setelah pengecekan sesi dalam dua request; **bukan** transaksi otorisasi + pembacaan sumber atomik dan tidak dapat dianggap siap Production. Migrasi safe least-privilege serta alur E2E empat peran tetap diperlukan.

## Jalankan

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD

node --test tests/m120-oidc-to-master-session-integration.test.mjs
node --test tests/m119-staff-oidc-negative-http.test.mjs
npm run qa:offline
npm run build
```

**Verifikasi runtime dari pemilik (8 November 2026): PASS.** M-120 **5/5**, M-119 **8/8**, QA offline keseluruhan **182/182 PASS** (0 gagal, 0 dilewati), Vite build **PASS** (123 modul). Log \`rate_limit_degraded\` berasal dari tes M-118 sintetis yang memang menguji kondisi degradasi. Ini bukan pengujian IdP nyata, database staging atau browser E2E. Langkah berikutnya: M-121 bootstrap atomik berbasis satu RPC, nonaktif secara default.

**Production tetap BLOCKED**. PR #3 tetap Draft. Semua 10 source writer M-095 serta 14 gerbang arsip M-090 `false`. Tidak ada SQL sekolah, login staf nyata, aktivasi `JG_STAFF_OIDC_MODE` atau `JG_STAFF_MASTER_CUTOVER`, merge, deployment, penerbitan laporan, atau perubahan desain PDF/Excel.
