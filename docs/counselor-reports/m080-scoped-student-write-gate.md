# M-080 — Scoped student-write gate, concurrency, dan bukti bypass

**31 Oktober 2026 — hanya untuk pengujian lokal.** Pemilik repository telah mengonfirmasi M-079 PASS (tiga tes PostgREST HTTP) pada commit `ceeabc6a8f8e5a86a70a5849b7fb9f59c793cc30`.

## Tujuan

M-079 membuktikan M-058 dapat menolak penambahan kegiatan yang sedang berlangsung, tetapi M-058 masih memakai global SHARE TABLE locks yang **tidak layak Production**. M-080 menguji prototipe kerja sama **kunci per siswa** yang sudah ada di M-059, tanpa mengaktifkannya di jalur aplikasi.

## Skenario

1. Memuat fixture eksperimen `tests/fixtures/m059-student-write-gates.sql` dan `tests/fixtures/m080-scoped-gate-http.sql` ke PostgreSQL 16 sementara di Docker.
2. RPC uji `m080_hold_student_gate` memegang gate untuk siswa fiktif A selama empat detik.
3. Saat gate A terkunci, permintaan `m059_cooperative_write` untuk siswa A harus menunggu, tetapi permintaan yang sama untuk siswa B harus segera selesai; versi gate kedua siswa akhirnya masing-masing 1.
4. **Kontrol negatif yang sengaja ada:** perubahan langsung melalui `PATCH students` untuk siswa A tetap dapat berjalan saat gate A ditahan. Hal ini membuktikan bahwa *writer* lama yang tidak ikut gate dapat melewatinya. Ini adalah alasan utama prototipe belum boleh dipakai di Production.
5. Tes memastikan semua RPC bantuan ditolak bagi pengguna anonim.

M-080 memakai dua tes HTTP dan satu pemeriksaan kontrak offline tambahan. Runner `scripts/m077-local-postgrest-smoke.ps1` menjalankan M-080 **setelah** M-077 dan M-079 dalam Docker bridge `--internal`, tanpa port atau volume yang dipublikasikan, menggunakan kredensial dan siswa fiktif. Semua resource sementara milik skrip dihapus melalui `finally`.

## PowerShell — eksekusi

Dari `feat/counselor-report-foundation` yang bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target, bukan hasil terverifikasi:** Node offline 23 tes PASS; M-077 HTTP 4 PASS; M-079 HTTP 3 PASS; M-080 HTTP 2 PASS. M-080 akan mencetak `M-080 PASS: per-student cooperative isolation and direct-writer bypass demonstrated.` setelah pengujian nyata berhasil.

## Production tetap diblokir

Prototipe M-059 bukan migrasi dan tidak dipakai handler aplikasi. Sebelum digunakan, seluruh writer yang mengubah data siswa, profil akademik, sikap, laporan konselor, jurnal siswa, atau nama guru/mapel yang tampil harus dikoordinasikan. Perubahan jurnal lintas siswa, master data bersama, serta penghapusan kegiatan dapat mengubah banyak snapshot sekaligus. Gate per siswa tidak dapat melindungi dari writer yang tidak ikut mengambil gate. Perlu strategi lintas penulis yang konsisten, transaksi serializable/retry atau audit clock yang terbukti, dan digest SHA-256 yang dihitung tepercaya.

Belum ada perubahan pada database sekolah, migrasi Production, API aktif, desain PDF/Excel, ataupun status Draft PR #3.
