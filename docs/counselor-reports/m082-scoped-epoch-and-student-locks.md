# M-082 — Scoped master epoch + student gate (eksperimen PostgreSQL lokal)

**31 Oktober 2026** · Jurnal Genius · **CI-only, tidak untuk Supabase sekolah atau Production**.

## Hasil tahap sebelumnya

Pemilik repository mengirim hasil `npm run qa:offline`: **29 PASS, 0 FAIL** untuk enam tes M-081 dan semua tes offline terdahulu. PR #3 tetap Draft. M-080 pada PostgreSQL/PostgREST lokal sebelumnya juga membuktikan bahwa penulis langsung menggunakan `service_role` dapat melewati kunci per siswa.

## Skenario yang disiapkan

Fixture **`tests/fixtures/m082-scoped-epoch-locks.sql`** memuat satu baris revision `m082_master_epoch` dan empat RPC sementara. Semua memerlukan `service_role`, memakai `SECURITY INVOKER`, dan **tidak** memasang `LOCK TABLE` / global SHARE locks pada tabel sumber sekolah.

Urutan kontrak kooperatif yang diuji:

1. *Pembaca representatif* `m082_read_hold` mengambil `SELECT ... FOR SHARE` pada **satu baris epoch**. Setelah itu mengambil kunci M-059 untuk siswa A, membaca nama siswa A dan nama guru fiktif, lalu menahan transaksi selama empat detik.
2. Selama pembaca A tertahan, `m082_rename_student` untuk A menunggu gate yang sama; penulis untuk siswa B tetap boleh berjalan. Keduanya memegang `FOR SHARE` pada epoch.
3. `m082_rename_teacher` menaikkan revision epoch melalui `UPDATE` sebelum memperbarui nama guru. Ia harus menunggu pembaca yang memiliki kunci `FOR SHARE` selesai. Nama yang dikembalikan pembaca adalah nilai **sebelum** pembaruan.
4. **Kontrol negatif disengaja:** `PATCH teachers` yang langsung memakai `service_role` tidak mengambil epoch; ia tetap bisa mengubah nama guru meskipun transaksi pembaca masih berjalan. Jadi mekanisme parsial **belum aman untuk Production**.
5. Seluruh RPC sementara dan epoch ditolak untuk anonim.

`tests/m082-epoch-student-lock-postgrest.test.mjs` memiliki **3 tes HTTP**. Satu tes statis pada `tests/m058-multisource-candidate-isolation.test.mjs` memastikan fungsi tetap CI-only, menolak penggunaan global `LOCK TABLE`, dan menjaga jaringan Docker internal/cleanup.

## Cara menjalankan di Windows PowerShell

Dari branch `feat/counselor-report-foundation` dengan working tree bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

Target M-082: **30/30 tes offline** dan **3/3 tes HTTP M-082**, setelah M-077 4/4, M-079 3/3, M-080 2/2. Runner akan mencetak:

    M-082 PASS: scoped epoch/gate coordination and direct master-writer bypass demonstrated.

**Ini target, bukan hasil tes yang sudah dijalankan.** Skrip tidak memodifikasi database sekolah; membuat PostgreSQL 16 + PostgREST + Node pada `docker network --internal`, tanpa port atau volume yang dipublikasikan, menghapus semua container dan network sementara setelahnya. Tidak menyimpan arsip baru dalam kasus M-082; hanya satu arsip fiktif M-079 tetap ada di dalam container sampai container dihapus.

## Apa yang belum dibuktikan

Eksperimen membaca *dua label* (nama siswa dan guru), **bukan** menghasilkan seluruh laporan atau menyimpan arsip immutable dalam satu transaksi. Walaupun menghindari global SHARE locks untuk kasus yang diuji, belum menutup penulis lain: revisi `journal_students`, tanggal/keanggotaan jurnal, laporan konselor, nilai akademik, master mapel, pembuatan siswa yang belum ada, serta jalur REST langsung. Selain itu belum ada verifikasi sesi/izin staf aktual, audit satu transaksi, canonical SHA-256 dari pihak tepercaya, retry/deadlock dan beban performa.

M-082 tidak membuat migrasi sekolah, tidak mengubah endpoint aktif atau UI, tidak mengaktifkan autentikasi staf, tidak melakukan merge/deploy PR #3, dan tidak mengubah blanko PDF/Excel. Tujuannya memberi bukti **parsial** sebelum desain yang benar-benar melindungi semua penulis dibuat.

Dokumentasi PostgreSQL: https://www.postgresql.org/docs/16/explicit-locking.html
