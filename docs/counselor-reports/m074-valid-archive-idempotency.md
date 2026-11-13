# M-074 — Arsip valid dan idempotensi pada PostgreSQL lokal

**31 Oktober 2026.** Prasyarat: M-072 telah PASS pada `27c3019` menggunakan PostgreSQL 16 Docker Desktop Windows, sebagaimana dibuktikan output PowerShell pemilik repository.

## Cakupan

File `tests/m074-valid-archive-idempotency-smoke.sql` dijalankan setelah negative smoke M-065 dalam container yang sama, hanya pada data siswa fiktif dan bulan Februari 2026. Seluruh skrip SQL dibungkus `BEGIN` / `ROLLBACK`.

Pengujian positif memeriksa:
1. Snapshot internal dengan student, profil dan sikap bernilai default, counselor null, kegiatan kosong, dan jumlah kehadiran nol berhasil disimpan sebagai `created`.
2. Mengulangi snapshot dan hash yang sama mengembalikan `reused` dengan UUID yang sama dan hanya satu baris arsip.
3. Identitas siswa berubah pada snapshot ditolak sebagai `STUDENT_CHANGED`.
4. Metadata `warnings` berubah tetapi menggunakan hash yang sama memicu benturan/tamper, bukan digunakan ulang.
5. Tidak ada duplikasi arsip. Skrip M-072 memeriksa arsip kosong setelah rollback dan menghapus container.

**Catatan penting:** nilai hash 64 heksadesimal dalam tes positif adalah placeholder skema untuk menguji idempotensi, bukan SHA-256 yang benar-benar diturunkan dari snapshot. Keabsahan hash yang dihitung tepercaya belum diimplementasikan; tidak boleh menyamakan hasil tes ini dengan keamanan Production.

## Jalankan di Windows

Dari folder repository, dengan Docker Desktop berstatus Linux Engine:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m072-local-postgres-smoke.ps1

Target dua baris konfirmasi: `M-072 PASS` dan `M-074 PASS`. Bila salah satu gagal, jangan nyatakan M-074 PASS dan jangan gunakan database sekolah untuk mengulang.

## Batas

Ini belum menguji satu transaksi penuh lewat PostgREST, input aktivitas nonkosong, laporan konselor submitted, penanganan phantom insert dan konkurensi, seluruh RLS, ataupun hash valid yang dihitung database. Prototipe M-058 masih memiliki global SHARE locks khusus CI, bukan strategi Production. PR #3 tetap Draft; tidak ada merge, deployment, pemakaian Supabase staging/Production, atau perubahan blanko PDF/Excel.
