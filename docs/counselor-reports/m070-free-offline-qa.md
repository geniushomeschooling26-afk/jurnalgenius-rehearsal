# M-070 — QA offline untuk GitHub Free

**30 Oktober 2026.** Berlaku pada Draft PR #3, branch feat/counselor-report-foundation.

## Tujuan

Mengulang pemeriksaan statis penting ketika GitHub Actions gagal sebelum runner aktif, tanpa meminta upgrade paket, menggunakan kuota CI, atau mengakses database sekolah.

## Menjalankan dari Windows PowerShell

Buka terminal di folder repository Jurnal Genius, lalu pastikan Node.js terpasang. Untuk kesetaraan dengan GitHub CI, gunakan Node.js 24.

    node --version
    git status --short
    git rev-parse HEAD
    npm run qa:offline

Perintah qa:offline menggunakan Node test runner bawaan; tidak perlu npm install, Docker, PostgreSQL, Vercel, kredensial Supabase, atau koneksi internet. Pastikan bekerja pada branch feat/counselor-report-foundation dan catat SHA yang benar-benar diuji. Jika ada perubahan lokal yang belum di-commit, hasil test mengacu pada working tree, bukan semata-mata SHA commit.

## Cakupan

- M-058: fixture eksperimen harus tetap terpisah dari endpoint sekolah; smoke SQL tetap rollback.
- M-061: inventaris writer akademik dan jalur tulis yang tidak boleh terlewat.
- M-062: fixture gate akademik tetap eksperimen CI-only.
- M-070: kesesuaian key snapshot root, siswa, profil, sikap, konselor dengan SQL M-065; batas warnings/missing; isolasi handler arsip.

## Batas bukti

PASS di qa:offline **hanya membuktikan pemeriksaan Node statis**, bukan bahwa PostgreSQL/PostgREST, transaksi serentak, RLS, PDF/Excel, ataupun browser E2E berhasil diuji. M-065 tetap belum PASS pada database sampai SQL smoke dan integrasi berjalan di PostgreSQL dan PostgREST sementara.

Jangan menggunakan URL/credential database sekolah untuk menguji fixture M-058/M-059/M-062. Jangan menjalankan SQL eksperimen ini terhadap Supabase staging maupun Production. Jangan merge PR atau deploy Production berdasarkan qa:offline saja.

## Status dan pelacakan

GitHub Actions sebelumnya gagal dengan runner_id=0 dan steps=[]; pencatatan dilakukan pada GitHub Issue #4. Paket GitHub Free bukan berarti Actions dinonaktifkan: batas pemakaian/billing aktual perlu dikonfirmasi oleh pemilik. Format blanko laporan PDF dan Excel tidak diubah.
