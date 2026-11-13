# M-076 — Konselor submitted dan jurnal terisi dalam arsip PostgreSQL fiktif

**31 Oktober 2026.** Dikerjakan setelah pemilik repository menunjukkan M-072 dan M-074 **PASS** pada commit d8d23a2 menggunakan Docker Desktop dan PostgreSQL 16.

## Skenario SQL baru

Dalam database Docker sementara milik skrip M-072:

- Membuat siswa fiktif, dua guru fiktif (pengajar dan konselor), mapel, profil akademik, sikap bulanan, laporan konselor **submitted** (tidak perlu verified), serta satu jurnal dengan kehadiran Hadir dan nilai.
- Menyusun snapshot internal yang konsisten dengan data palsu tersebut; memeriksa hasil **created** dan **reused** dari fungsi prototipe M-058.
- Mengubah bergiliran laporan konselor, isi materi jurnal, NIS profil, serta sikap bulanan. Snapshot lama harus ditolak berturut-turut dengan `COUNSELOR_CHANGED`, `JOURNALS_CHANGED`, `PROFILE_CHANGED`, dan `ATTITUDES_CHANGED`.
- Memastikan hanya satu arsip asli terdapat di transaksi uji, lalu melakukan `ROLLBACK`. Skrip M-072 kemudian memastikan arsip global kembali **nol** dan menghapus container.

Semua pengujian tetap lokal menggunakan `postgres:16 --network none`, tanpa memasang `psql` di Windows dan tanpa memakai Supabase sekolah. Tidak mengubah rute API, migrasi Production, atau desain PDF/Excel.

## Cara menjalankan

Dari checkout bersih branch feat/counselor-report-foundation dengan Docker Desktop Linux engine aktif:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m072-local-postgres-smoke.ps1

Node static suite memiliki **19 tes** setelah M-076. PostgreSQL diharapkan menampilkan **M-072 PASS, M-074 PASS, M-076 PASS**. Ini target, **belum hasil yang telah dieksekusi**.

## Keterbatasan

M-076 tidak menguji dua transaksi paralel, phantom inserts, PostgREST HTTP/authorization, hash SHA-256 tepercaya, maupun lock granular yang layak Production. Hash sintetis 64 digit hanya pengenal untuk tes. Prototipe M-058 masih memakai global SHARE TABLE locks, sehingga tidak boleh dipakai di sistem aktif. PR #3 tetap Draft tanpa merge atau deployment.
