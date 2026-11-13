# M-063 — Fail-Closed Snapshot SQL pada Prototipe Atomik M-058

**27 Oktober 2026.** Branch pengembangan `feat/counselor-report-foundation`, PR #3 tetap **Draft**.

## Temuan

Pada prototipe SQL **CI-only** M-058, pemeriksaan field seperti `p_snapshot->>'issuable'<>'false'` atau `jsonb_typeof(p_snapshot->'activities')<>'array'` menghasilkan **SQL NULL**, bukan TRUE, bila field JSON hilang atau bernilai JSON null. Dalam fungsi PL/pgSQL, `IF NULL THEN` tidak memasuki cabang penolakan. Karena itu, sebagian snapshot cacat mungkin melewati tahap validasi awal (meski dapat gagal pada pemeriksaan sumber berikutnya). Snapshot tersebut harus ditolak secara eksplisit **sebelum mengambil lock tabel dan sebelum INSERT**.

## Perubahan pada M-063

1. `tests/fixtures/m058-multisource-atomic-snapshot.sql`:
   - Memakai `IS DISTINCT FROM` pada `reportType`, `finalized`, `issuable`, `activityTruncated`, serta seluruh pemeriksaan `jsonb_typeof` untuk struktur profil, sikap, kegiatan, rekap hadir, ketidaklengkapan dan peringatan.
   - Memeriksa kehadiran **kunci JSON `counselor`** secara eksplisit. Nilai `null` tetap diperbolehkan bila laporan konselor belum dikirim atau sedang dalam koreksi; menghilangkan kuncinya tidak diperbolehkan.
   - Membandingkan identitas siswa, daftar aktivitas dan rekap absensi secara **NULL-safe** agar nilai yang hilang tidak dianggap cocok secara tidak sengaja.
   - Tetap hanya berlaku untuk fixture CI. Tidak ada migrasi database sekolah ataupun aktivasi fungsi pada route aktif.
2. `tests/m058-atomic-snapshot-smoke.sql`: sekarang mengulang panggilan fixture dengan **13 field wajib dihilangkan satu per satu** dan **9 field diganti menjadi JSON `null`**, mewajibkan `INVALID_SNAPSHOT` pada seluruh kasus. Perbandingan assertion SQL juga menggunakan `IS DISTINCT FROM` supaya respons tanpa `code` tidak secara salah dianggap lolos.
3. `tests/m058-multisource-candidate-isolation.test.mjs`: menambahkan penjagaan berbasis berkas atas pemeriksaan `IS DISTINCT FROM` dan cakupan smoke yang baru.

## Verifikasi dan keterbatasan

- Pemeriksaan ulang langsung terhadap tiga berkas GitHub yang telah diperbarui menunjukkan semua penanda validasi dan kasus uji tercatat; sintaks JavaScript tes isolasi berhasil diparse. **Ini adalah verifikasi statis**, bukan hasil eksekusi SQL.
- **Belum ada PASS PostgreSQL.** GitHub Actions terakhir pada proyek masih gagal sebelum runner dialokasikan (`steps=[]`). Setelah Actions pulih, jalankan `database-constraints` dan `security-and-regression` M-058–M-063, perbaiki masalah nyata bila muncul, kemudian cocokkan kedua hasil terhadap SHA commit yang sama. Jangan menjadikan status Preview pengganti uji SQL.
- `M-058` menggunakan penguncian **seluruh tabel sumber**, hanya untuk membuktikan konsistensi transaksi dalam fixture; **tidak layak Production**. `M-059/M-062` memakai gate per siswa, tetapi belum semua penulis jurnal, profil, sikap, konselor, dan master guru/mapel ikut menggunakan gate.
- Masih perlu validasi hash kanonik di sisi tepercaya, audit atomik, otorisasi staf individual, pemeriksaan dampak perubahan lintas siswa dan perlindungan terhadap penulisan tak terkoordinasi sebelum migrasi nyata.

**Batas proyek tetap:** PR Draft, tidak ada merge main, tidak ada Production deploy atau perubahan Supabase staging/Production, tidak ada penerbitan kepada orang tua, dan **blanko PDF/Excel tidak berubah**. Laporan konselor berstatus `submitted` tetap otomatis masuk pratinjau internal tanpa verifikasi Admin Akademik.
