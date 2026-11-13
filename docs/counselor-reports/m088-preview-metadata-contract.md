# M-088 — Konsistensi metadata pratinjau dengan sumber yang diverifikasi

**3 November 2026 — Jurnal Genius · hanya untuk PostgreSQL 16/PostgREST lokal.** PR #3 tetap Draft. Tidak ada migrasi Supabase sekolah, endpoint aktif baru, penerbitan laporan, atau perubahan PDF/Excel.

## Bukti sebelumnya

Pengguna mengirim log lengkap pengujian HTTP M-077 sampai M-087: **28 PASS, 0 FAIL**, pada SHA yang benar-benar diuji `3159aa783dce6ffe102dc51d528a0ea5252bc6e6`. Commit `5ffa8ae` setelahnya hanya memperbarui dokumentasi M-087. Hasil QA offline 35/35 terbaru **belum** dikirim dan tidak boleh diklaim PASS.

M-086 membuktikan bahwa penghitungan hash JSONB oleh PostgreSQL masih dapat dilewati melalui RPC M-058 lama yang menerima hash palsu. M-087 membuktikan bahwa metadata `missing` dan `warnings` yang direkayasa bisa membuat arsip dengan hash DB benar walaupun sumber lainnya identik. Hash yang kuat tidak menjamin asal informasi.

## Aturan yang benar-benar sudah diterapkan pada aplikasi

Fungsi `buildMonthlyStudentPreview` dalam `server/api/_lib/studentMonthlyPreview.js` membentuk **10 kondisi kelengkapan** dan **empat pesan peringatan tetap**. `missing` berasal dari:
- NIS, kelas, nama wali, program akademik;
- kombinasi tempat/tanggal lahir dan nomor kontak/alamat wali;
- laporan konselor yang belum `submitted`/belum layak masuk draf;
- jurnal siswa yang kosong atau terpotong;
- enam aspek sikap yang belum lengkap.

`warnings` tidak bebas diisi oleh pemanggil; terdapat empat kalimat khusus yang menjelaskan status **pratinjau internal**, perhitungan kehadiran per baris, ketiadaan nomor sesi dan ketentuan nilai/sikap yang belum disahkan. Keputusan `submitted` otomatis masuk **DRAF INTERNAL orang tua** tanpa verifikasi wajib Admin Akademik tetap berlaku.

## Eksperimen M-088

`tests/fixtures/m088-preview-metadata-contract.sql` berisi dua RPC **CI-ONLY**, `SECURITY INVOKER`, EXECUTE untuk `service_role` saja.

1. `m088_expected_metadata(p_snapshot)` menghitung ulang `missing` serta `warnings` secara deterministik berdasarkan sumber DTO pada snapshot. Fungsi ini tidak menyimpan arsip.
2. `m088_archive_with_metadata_guard(student,month,snapshot)` menolak metadata dengan nilai, jumlah, atau urutan yang berbeda (kode `METADATA_MISMATCH`), lalu memanggil M-086. M-086 memanggil M-058 yang memeriksa sumber data database dan memakai **global SHARE TABLE locks yang tidak boleh dipakai Production**.

`tests/m088-preview-metadata-contract-postgrest.test.mjs` memuat **tiga tes HTTP** pada siswa fiktif dan Mei 2026, setelah M-087:
- Snapshot dengan metadata sesuai kebijakan lolos dan arsip disimpan/digunakan ulang. Kumpulan pesan diuji secara independen terhadap konstanta ekspektasi yang berbeda dari keluaran SQL.
- Penambahan pesan rekaan atau pengubahan urutan `missing` ditolak wrapper M-088. **Kontrol negatif disengaja:** memanggil M-086 secara langsung masih berhasil menyimpan arsip dengan pesan rekaan, membuktikan bahwa proteksi wrapper bukan proteksi penuh ketika RPC lama bisa diakses.
- Perubahan identitas siswa yang bertentangan dengan database ditolak sebagai `STUDENT_CHANGED`. Input invalid dan pemanggil anonim ditolak.

Satu tes offline baru pada `tests/m058-multisource-candidate-isolation.test.mjs` mengekstrak 10 kalimat `missing` dan empat kalimat `warnings` dari fungsi pratinjau aktif dan membandingkannya **tepat dan berurutan** terhadap fixture SQL M-088. Perubahan kebijakan aplikasi tanpa pembaruan eksperimen menggagalkan QA.

Runner `scripts/m077-local-postgrest-smoke.ps1` memuat fixture M-088 setelah M-086 dan menjalankan M-088 setelah M-087. Total arsip fiktif saat akhir seharusnya **enam**: satu Februari M-079, tiga April M-086/M-087, dan dua Mei M-088 (satu sesuai kebijakan, satu bypass). Seluruhnya berada dalam container PostgreSQL sementara di Docker bridge `--internal`; resource dibersihkan oleh `finally` dengan peringatan bila gagal.

## Batas keamanan yang belum teratasi

M-088 **hanya** memeriksa konsistensi metadata terhadap **snapshot yang diberikan**. Penelusuran asal data ke database dilakukan **melalui** prototipe M-058; sehingga proteksi ini tidak berlaku jika pengguna `service_role` memanggil M-058/M-086 secara langsung. M-058 juga belum mengganti global table lock dengan protokol semua writer yang aman; penghitungan hash PostgreSQL tidak cocok byte demi byte dengan `canonical(snapshot)` Node; sesi, izin staf, penyimpanan audit dan semua sumber belum ditutup dalam desain Production.

Ada dua arah solusi yang masih perlu diselesaikan sebelum rilis: membangun snapshot lengkap beserta metadata **dari sumber database dalam satu transaksi**, atau menempatkan seluruh operasi penyimpanan di belakang satu jalur transaksi yang tepercaya dan menghilangkan seluruh pemanggilan langsung yang melewati gate. Kedua opsi memerlukan uji konkurensi, rollback, hak akses, hash kanonik, serta keputusan rollout yang disetujui.

## Uji Windows PowerShell

Dari working tree bersih di branch `feat/counselor-report-foundation`:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target M-088, bukan bukti pengujian nyata**: 36/36 Node offline (35 sebelumnya + satu baru), dan 31/31 HTTP total (M-077–M-087 28, M-088 tiga). Pesan akhir yang harus muncul:

    M-088 PASS: preview metadata guard rejects invented notes, raw DB-hash RPC still bypasses.

Jangan menggabungkan PR #3, jangan memakai SQL tes sebagai migrasi sekolah, jangan menjalankan fixture di Supabase staging/Production, jangan mengubah desain rapor atau menerbitkan arsip internal sebagai laporan final.
