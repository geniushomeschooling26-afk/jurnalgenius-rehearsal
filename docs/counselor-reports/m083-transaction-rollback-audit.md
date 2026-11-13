# M-083 — Transaksi rollback dan audit atomik (PostgreSQL lokal)

**31 Oktober 2026 · Jurnal Genius · PR #3 Draft.** Tahap ini menambah pengujian nyata untuk membuktikan bahwa kegagalan pada RPC PostgreSQL tidak boleh menyisakan sebagian perubahan. Ini **fixture pengujian**, bukan perubahan pada database sekolah, bukan migrasi, dan bukan endpoint Production.

## Bukti tahap sebelumnya

Pemilik repository telah mengonfirmasi di Windows pada commit `339041da5c608d2aa990010abe04e5f65b820cfd`: M-077 4/4 PASS, M-079 3/3 PASS, M-080 2/2 PASS, dan M-082 3/3 PASS (total 12/12 HTTP). Pengujian offline M-081 terpisah 29/29 PASS. M-082 membuktikan koordinasi terbatas dapat berjalan tetapi perubahan langsung pada master guru masih melewati epoch: ini **masih risiko Production**.

## Penambahan M-083

- `tests/fixtures/m083-transaction-rollback.sql`: tabel audit uji `m083_test_audit` dan RPC `m083_student_change_with_audit` dengan `SECURITY INVOKER`, akses `service_role` saja. Memegang `FOR SHARE` pada master epoch M-082 dan gate siswa M-059 sebelum mengubah nama siswa, revision gate, dan menyisipkan audit. Parameter `p_abort=true` dengan sengaja memicu `M083_INJECTED_FAILURE` **setelah** ketiga perubahan tersebut: semuanya harus batal bersamaan.
- `tests/m083-rollback-postgrest.test.mjs`: **3 pengujian HTTP**. Pertama menyuntik kegagalan lalu memeriksa tidak ada perubahan nama, gate, audit atau epoch; kemudian mengulang sebagai transaksi sukses dan menuntut tepat satu audit. Kedua memanggil perubahan nama guru M-082 dengan UUID guru fiktif yang tidak ada, memastikan epoch yang sempat dinaikkan juga ikut rollback. Ketiga mengecek akses anonim tidak dapat melihat audit atau memanggil helper.
- `scripts/m077-local-postgrest-smoke.ps1`: memasang fixture M-083 sesudah M-082, menjalankan tesnya setelah suite M-082, dan memastikan tidak ada arsip tambahan. Jaringan Docker tetap `--internal`, tanpa port terpublikasi atau volume persisten, dan container/network unik dihapus dalam `finally`.
- `tests/m058-multisource-candidate-isolation.test.mjs`: satu tes statis tambahan memastikan SQL tidak memakai penguncian tabel global, helper tidak terbuka ke anonim, dan runner tetap terisolasi.

## Windows PowerShell

Dari branch `feat/counselor-report-foundation` dengan working tree bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target, belum bukti PASS:** 31 tes offline dan 3 tes HTTP M-083 (di samping M-077 4, M-079 3, M-080 2, M-082 3). Keberhasilan runner M-083 harus mencetak:

    M-083 PASS: failed transactions rolled back student, gate, audit and master epoch.

Data yang ditulis saat pengujian hanya data fiktif dalam PostgreSQL container sementara; tidak memakai ROLLBACK global untuk seluruh suite HTTP, karena tiap HTTP request adalah transaksi tersendiri. Container pengujian akhirnya dihapus, tetapi pesan cleanup mengindikasikan pelaksanaan penghapusan, bukan bukti terpisah bahwa resource Docker sudah tidak ada.

## Batas desain

M-083 membuktikan rollback **untuk operasi fiktif yang terkoordinasi**, bukan transaksi penyimpanan draf rapor lengkap. Fungsi ini tidak memverifikasi sesi staf, otorisasi siswa, digest SHA-256 kanonik, keanggotaan jurnal lintas bulan, fan-out nama guru/mapel, audit sekolah asli, atau semua direct writer. Pengujian juga bukan pembuktian toleransi deadlock, retry, atau performa. Jangan merge PR #3, jangan deploy ke Production, jangan mengubah Supabase sekolah atau blanko PDF/Excel, dan jangan mengaktifkan prototipe gate parsial.

Referensi PostgreSQL 16: https://www.postgresql.org/docs/16/tutorial-transactions.html
