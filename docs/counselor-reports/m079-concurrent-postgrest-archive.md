# M-079 — Parallel archive and phantom writer smoke via PostgREST

31 Oktober 2026. Jurnal Genius, PR #3 tetap Draft.

## Dasar bukti

Pemilik repository melaporkan M-077 PASS pada commit 6000e4e470a000dd75da3570ac95d7c0b2f3de20. M-077 membuktikan PostgREST lokal dan otorisasi dasar dapat berjalan di jaringan Docker internal. M-079 memperluas pengujian, bukan mengubah migrasi Supabase maupun endpoint aktif.

## Kasus M-079

- Enam permintaan HTTP bersamaan mengirim snapshot internal siswa fiktif yang identik ke RPC kandidat M-058. Diharapkan hanya satu hasil created, lima reused, UUID sama, dan satu baris arsip.
- Jurnal Februari fiktif dibuat tetapi awalnya belum terhubung ke siswa. Fungsi fixture khusus tes M-079 membuat tautan journal_students lalu menahan transaksi empat detik.
- RPC pengamat memeriksa apakah transaksi penulis benar-benar memegang RowExclusiveLock. Setelah itu permintaan arsip snapshot lama dimulai: harus tertahan, kemudian mengembalikan JOURNALS_CHANGED setelah penulis menyelesaikan transaksi.
- RPC pembantu M-079 harus menolak pemanggil anonim.

Berkas fixture tests/fixtures/m079-http-concurrency.sql bersifat LOCAL TEST FIXTURE ONLY, bukan migrasi. Skrip tests/m079-postgrest-concurrency.test.mjs berjalan dalam container Node yang tidak mempunyai akses ke database sekolah. M-079 dihubungkan sebagai tahap terpisah sesudah empat tes otorisasi M-077 pada scripts/m077-local-postgrest-smoke.ps1.

## Windows PowerShell

Gunakan branch feat/counselor-report-foundation dengan working tree bersih dan Docker Desktop Linux engine aktif:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

Target QA offline 22/22, M-077 HTTP 4/4, M-079 HTTP 3/3. Hanya ketika eksekusi Docker nyata lulus, runner mencetak M-079 PASS.

Setiap eksekusi membuat tiga container sementara di network Docker --internal tanpa port yang dipublikasikan, menggunakan siswa fiktif dan token JWT sementara. Data HTTP terhapus saat container dibuang; ini bukan satu transaksi ROLLBACK seperti M-072. Blok finally membersihkan container dan network khusus M-077/M-079. Tidak perlu menjalankan ulang pengujian terhadap database sekolah.

## Batas pengujian

Tes ini memverifikasi efektivitas global SHARE locks dalam prototipe **CI-only** M-058 terhadap penulis phantom. Global SHARE lock membekukan penulis tabel lain dan tidak boleh dijadikan desain Production. M-079 tidak memverifikasi transaksi tanpa global lock, isolasi antar siswa yang aman, hash SHA-256 tepercaya, sesi admin sekolah, keseluruhan kebijakan RLS, maupun keamanan rilis. Jangan merge PR #3 atau deploy ke Production; desain laporan PDF/Excel yang disetujui tidak berubah.
