# Jurnal Genius Homeschooling — Vite + React

> **Status kerja (12 November 2026):** [Checklist progres / bukti pengujian](docs/counselor-reports/CURRENT_PROGRESS.md) · [Instruksi untuk agen](AGENTS.md).
> PR [#3](https://github.com/geniushomeschooling26-afk/jurnalgenius/pull/3) remains **OPEN/DRAFT — NOT merged or Production-approved**. **Technical PASS; staging/Production BLOCKED. Next M-141 counselor individual session provisioning, scoped reads/bootstrap/UI/logout and revocation proof.** [GitHub Actions #43177039999](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43177039999), exact tested commit `2926030391ef5e6cfef1e7692d1afb6f8ffcecab`: **all 3 jobs SUCCESS** — M-140 focused **6/6**, full offline **325/325**, npm full/omit-dev audit **0/0**, Vite 7.3.8 **123 modules**, one Vercel function, synthetic Chromium **9/9**, M-140 actual PostgreSQL/PostgREST **5/5**, prior disposable regressions PASS and cleanup reported. M-140 scoped counselor writer candidate: independent deny-first API mode, opaque counselor write session + CSRF + strict rate limit, exact student/month grant, restricted SQL owner, maintenance lock, version CAS, atomic source/gate/events/audit; legacy admin review retired with 410 for authenticated admin, old raw DML and RPC EXECUTE revoked in disposable fixture only. No school DB, hosted flags, deployment, merge or report publication. Legacy GET is unchanged and not scope proof; counselor login/provisioning, CSRF bootstrap, logout, scoped read/UI and clean migration rehearsal remain. Submitted counselor automatic parent-draft inclusion, verified history and approved PDF/XLSX layout preserved. M-132 eight blockers, M-095 0/10, M-090 0/14, PR #3 OPEN/DRAFT, productionReady=false, activateWriters=false.


Aplikasi jurnal kelas berbasis web, deploy di Vercel dengan Serverless API proxy ke Google Apps Script.

---

## 🚀 Deploy ke Vercel (step-by-step, no mistake)

### Langkah 1 — Push ke GitHub

```bash
git init
git add .
git commit -m "init: jurnal genius"
git remote add origin https://github.com/USERNAME/jurnal-genius.git
git push -u origin main
```

### Langkah 2 — Import di Vercel

1. Buka [vercel.com/new](https://vercel.com/new)
2. Klik **Import Git Repository** → pilih repo yang baru dipush
3. Di halaman konfigurasi, pastikan:
   - **Framework Preset**: `Vite` (auto-detected)
   - **Root Directory**: `.` (biarkan default)
   - **Node.js Version**: `22.x` (pilih di Settings jika perlu)
   - **Install Command**: sudah terisi dari `vercel.json` → `corepack enable && pnpm install --no-frozen-lockfile`
   - **Build Command**: `pnpm run build`
   - **Output Directory**: `dist`

### Langkah 3 — Set Environment Variable

Di halaman yang sama, klik **Environment Variables**, tambahkan:

| Name | Value |
|------|-------|
| `GAS_WEB_APP_URL` | `https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec` |
| `GAS_API_SECRET` | Shared secret acak 32+ karakter; nilai yang sama disimpan di Script Properties GAS |

> URL ini dari Google Apps Script → Deploy → Manage deployments → Web App URL. `GAS_API_SECRET` jangan pernah di-commit; simpan juga sebagai Script Property dengan key yang sama.

### Langkah 4 — Deploy

Klik **Deploy**. Tunggu ~1-2 menit. Done ✅

---

## 🔁 Redeploy setelah edit

Setiap `git push` ke branch `main` akan trigger auto-deploy.

Jika perlu clear cache:
```
Vercel Dashboard → project → Deployments → titik tiga → Redeploy → centang "Clear Build Cache"
```

---


## 🗂️ Pembaruan Google Sheets

Perubahan pada file `gas/Code.gs` tidak ikut aktif hanya dengan deploy Vercel. Setelah memperbarui repository:

1. Buka proyek **Google Apps Script** yang terhubung ke spreadsheet.
2. Ganti isi `Code.gs` dengan file `gas/Code.gs` dari proyek ini.
3. Pastikan Script Property `GAS_API_SECRET` sudah diisi dengan secret yang sama seperti environment Vercel.
4. Simpan, lalu pilih fungsi `applyDatabaseCleanup` dan klik **Run** satu kali.
5. Deploy ulang Web App melalui **Deploy → Manage deployments → Edit → New version → Deploy**.

Fungsi `applyDatabaseCleanup` akan:
- menghapus tab lama `RequestLog`/`Request Log`;
- menyembunyikan kolom `Session Key` pada seluruh tab jurnal bulanan;
- menampilkan nama pengajar hanya pada row pertama setiap sesi tanpa menghapus nilai aslinya;
- membangun ulang tab `Rekap Sesi <Bulan> <Tahun>` dari data jurnal yang sudah ada;
- mempertahankan pencegahan data ganda melalui penyimpanan internal Apps Script;
- mengarahkan input jurnal ke tab bulanan berdasarkan tanggal, misalnya `Jurnal Juli 2026`.

---

## 💻 Development Lokal

```bash
# 1. Enable pnpm via corepack
corepack enable

# 2. Install dependencies
pnpm install

# 3. Buat file .env.local
cp .env.example .env.local
# Edit .env.local, isi GAS_WEB_APP_URL

# 4. Jalankan
pnpm dev
```

> API `/api/submit-jurnal` tidak bisa diuji lokal tanpa Vercel CLI.
> Untuk test lokal: `npm i -g vercel` → `vercel dev`

---

## 📁 Struktur

```
├── api/
│   └── submit-jurnal.js   # Serverless function — proxy ke Google Apps Script
├── gas/
│   └── Code.gs            # Backend Google Apps Script
├── src/
│   ├── App.jsx            # UI utama (multi-step form)
│   ├── data.js            # Data kakak, mapel, siswa
│   ├── index.css          # Styling
│   └── main.jsx           # React entry point
├── index.html             # HTML template
├── package.json
├── vite.config.js
└── vercel.json            # Konfigurasi Vercel
```

---

## ⚙️ vercel.json — penjelasan

```json
{
  "functions": { "api/submit-jurnal.js": { "runtime": "nodejs22.x" } },
  "routes": [
    { "src": "/api/(.*)", "dest": "/api/$1" },   ← API route
    { "src": "/(.*)", "dest": "/index.html" }    ← SPA fallback
  ]
}
```

SPA fallback wajib ada agar React Router tidak 404 saat refresh halaman.

---

## 🔑 Environment Variables

| Variable | Keterangan | Contoh |
|----------|-----------|--------|
| `GAS_WEB_APP_URL` | URL deploy Google Apps Script | `https://script.google.com/macros/s/ABC.../exec` |
| `GAS_API_SECRET` | Shared secret Vercel → GAS | random 32+ karakter |

### M-141 candidate (verification pending)

Individual counselor sessions and scoped UI: [runbook](docs/counselor-reports/m141-counselor-session-lifecycle.md). Default-OFF, disposable SQL only; no hosted rollout. Local offline 332/332 and Vite build PASS; new database/browser proofs pending.
