# M-089 — Eksperimen pembatasan jalur penyimpanan arsip (CI-only)

Tanggal: 3 November 2026. **Bukan migrasi Supabase sekolah. PR #3 tetap Draft.**

## Bukti tahap sebelumnya

Pemilik repository membuktikan 31/31 tes HTTP PostgREST PASS di commit `d265da40efb3d435e5a7f0313021ccd90b2d01aa`. M-088 berhasil menyaring metadata rekaan melalui wrappernya, tetapi akses langsung ke M-086 masih bisa melewati validasi.

## Perubahan eksperimen M-089

Fixture `tests/fixtures/m089-restricted-archive-entrypoint.sql` dijalankan secara khusus **setelah semua pengujian M-077 sampai M-088 selesai**. Ini penting karena revokasi akses di awal akan merusak tes kontrol negatif lama yang memang perlu membuktikan bypass.

Fixture membatasi izin akses `service_role` ke RPC M-058, M-086 dan M-088, serta mencabut `INSERT` langsung ke `student_report_draft_archives`. Sebagai pengganti khusus tes, dibuat `m089_guarded_archive_boundary` yang memanggil M-088 dan ditawarkan hanya ke `service_role`. Fixture memberitahu PostgREST untuk memuat ulang schema cache.

**Peringatan tegas:** wrapper M-089 adalah `SECURITY DEFINER` yang dimiliki akun admin PostgreSQL pada container tes. Ini sengaja digunakan hanya untuk pengujian grant setelah hak `service_role` dicabut. Jangan menggunakannya sebagai desain Production: pemilik fungsi dapat melewati RLS, dan tidak ada pemeriksaan sesi/identitas staf sekolah, kepemilikan siswa, status pencabutan akses, atau audit otorisasi. Supabase menyarankan penanganan khusus untuk fungsi SECURITY DEFINER dan penetapan `search_path`.

`tests/m089-restricted-archive-permissions-postgrest.test.mjs` memuat empat tes HTTP:
1. Penolakan pemanggilan RPC M-058, M-086 dan M-088 langsung oleh token `service_role` yang biasanya dapat mengaksesnya.
2. Penolakan `POST` langsung ke tabel arsip, tetapi hak `SELECT` tetap dapat digunakan.
3. Jalur M-089 yang diuji menghasilkan dan memakai ulang arsip **June 2026 fiktif**, menolak metadata buatan, serta hanya menambah satu arsip untuk June.
4. Pemanggilan M-089 oleh akun anonim ditolak.

Runner `scripts/m077-local-postgrest-smoke.ps1` baru memasang fixture M-089 setelah M-088; menghitung **7** arsip fiktif (Februari 1, April 3, Mei 2, Juni 1), semuanya dalam Docker bridge `--internal` tanpa port host dan volume persisten. Pembersihan resource dijalankan dalam `finally`.

## Status yang harus dinyatakan secara akurat

Berkas fixture, HTTP dan runner sudah ditambahkan ke GitHub. Upaya penambahan tes regresi offline M-089 mendapat pembatasan sehingga **belum tersimpan**. M-089 juga **belum diuji pada PostgreSQL**; jangan menyatakan PASS. Target Node offline masih **36 tes** bila tidak ada tambahan lain; target HTTP setelah tambahan M-089 adalah **35 tes**. Hasil nyata harus dikonfirmasi dengan SHA repository dan keluaran Windows.

## Pengujian Windows PowerShell

Pastikan branch `feat/counselor-report-foundation` dan working tree bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

Pesan yang diharapkan hanya jika seluruh tes lulus:

    M-089 PASS: raw RPCs and direct INSERT denied; test-only guarded archive remains available.

## Production blockers

Walau semua pengujian di atas lulus, mekanisme ini **tidak** membuktikan keutuhan sumber sekolah terhadap penulis yang tidak menggunakan gate. M-058 masih memakai global SHARE locks; ada kendala canonical SHA-256 lintas PostgreSQL/Node, autentikasi dan otorisasi staf aktual, transaksi audit lengkap, penyusunan snapshot sepenuhnya di sisi tepercaya, dan kebijakan RLS/fungsi SECURITY DEFINER yang harus diaudit. Tidak ada perubahan ke Production, data sekolah, desain PDF/Excel, atau kebijakan konselor submitted ke DRAF INTERNAL.
