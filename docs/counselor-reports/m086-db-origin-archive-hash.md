# M-086 — Digest arsip yang dihitung dalam transaksi PostgreSQL

**31 Oktober 2026 · CI-ONLY · PR #3 Draft.** Tahap ini menyiapkan pembuktian batas desain, bukan aktivasi endpoint arsip baru pada sekolah.

## Bukti sebelumnya

Pemilik repository mengonfirmasi M-085 PASS pada commit `f00849bf5512a765fa9524d624d59dda8f9ed3bb`. Total **22/22 tes HTTP** M-077/M-079/M-080/M-082/M-083/M-084/M-085 PASS. M-085 menunjukkan bahwa hash `jsonb::text` PostgreSQL tidak setara dengan `canonical(snapshot)` Node dan bahwa memeriksa hash teks JSON yang disuplai klien tidak menjamin teks tersebut benar-benar kanonik.

## Perubahan dan eksperimen M-086

- `tests/fixtures/m086-db-generated-archive-hash.sql` membuat RPC sementara `m086_archive_with_db_digest(p_student_id,p_month,p_snapshot)`, dengan hak `EXECUTE` **hanya service_role**, `SECURITY INVOKER` dan validasi dasar input. **Tidak ada argumen `p_hash`.** RPC menghitung `sha256(convert_to(p_snapshot::text,'UTF8'))` sendiri, lalu memanggil kandidat arsip M-058 dalam transaksi yang sama. Digest berasal dari representasi JSONB PostgreSQL, **bukan** format kanonik Node.
- `tests/m086-db-generated-archive-postgrest.test.mjs` menambahkan **3 tes HTTP** pada siswa fiktif M010-S1 bulan April 2026. Snapshot dibangun dari arsip Februari M-079 dan identitas siswa terbaru dari database, disesuaikan ke bulan April tanpa kegiatan. Pengujian memeriksa satu arsip dibuat, pemanggilan kedua menggunakan ulang arsip tersebut, serta hash arsip identik dengan perhitungan DB yang dilakukan secara terpisah pada M-084.
- **Kontrol negatif penting:** RPC M-058 lama tetap tersedia bagi `service_role` dan **masih menerima `p_hash` buatan**. Tes langsung memanggil M-058 dengan snapshot April yang sama dan hash palsu, lalu memastikan dua baris April dengan isi identik tetapi hash berbeda dapat tersimpan. Ini membuktikan bahwa menambahkan wrapper aman saja tidak cukup: RPC lama juga harus ditutup atau seluruh akses tulis harus dialihkan dengan strategi izin yang disepakati.
- Tes ketiga menolak argumen hash tambahan pada wrapper, menolak snapshot bukan objek, dan memastikan anonim tidak dapat menjalankannya.
- Runner Docker lokal melanjutkan M-086 setelah M-085; penghitung arsip akhir seharusnya **3 baris fiktif**: satu arsip Februari M-079, satu arsip April dengan digest DB, dan satu arsip April lewat bypass M-058. Semua data hilang saat container sementara dibuang.

## Kekurangan yang sengaja belum diselesaikan

M-086 masih **memanggil M-058 yang menggunakan global SHARE TABLE locks**, sehingga ia tidak memperbaiki skalabilitas maupun sinkronisasi semua writer. Hash dihitung di database, tetapi belum ada kanonisasi Node/PostgreSQL yang sama byte-per-byte, verifikasi staf individual dalam transaksi, audit dari identitas asli, pembatasan bypass `service_role`, atau snapshot yang dibangun langsung dari sumber terpercaya alih-alih menerima `p_snapshot` dari pemanggil. Klaim digest tepercaya hanya berlaku bagi asal perhitungan hash terhadap JSONB yang diterima, **bukan** provenance snapshot dari sumber sekolah.

Tidak ada perubahan pada migrasi Supabase sekolah, API aktif, format PDF/Excel, maupun alur laporan konselor `submitted` yang otomatis masuk DRAF INTERNAL orang tua tanpa verifikasi wajib.

## Cara menguji di Windows PowerShell

Checkout `feat/counselor-report-foundation` harus bersih. Docker Desktop Linux engine aktif:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target, belum dieksekusi:** QA offline 34 tes (M-085 sebelumnya 33 + M-086 satu), HTTP total **25 tes** (22 sebelumnya + 3 M-086). Pada keberhasilan seharusnya muncul:

    M-086 PASS: DB-generated archive digest and legacy raw-RPC bypass demonstrated.

Jangan memasukkan fixture ke migrations, jangan mengaktifkan M-058/M-086 pada database sekolah, jangan merge/deploy PR #3, dan jangan menerbitkan laporan.
