# M-032 — Konsistensi Keterangan pada pratinjau dan ekspor

**Tanggal:** 24 Oktober 2026. **Status:** Implemented on Preview; laporan tetap `DRAF INTERNAL`.
**Keputusan pengguna:** desain blanko awal dipertahankan; tidak membuat desain alternatif baru. M-031 versi desain sebelumnya telah dibatalkan.

## Temuan fungsi

Halaman Admin Akademik → Laporan Siswa → Pratinjau Laporan Individu menggunakan ekspresi `activity.attendanceNote || activity.academicNote` untuk kolom Keterangan. Jika kedua catatan berbeda sama-sama ada, UI hanya menampilkan **catatan absensi**, sedangkan PDF dan Excel awal memakai `reportActivityRemark` dan menyertakan **keduanya**. Akibatnya admin bisa menyetujui/arsipkan draf berdasarkan tampilan yang tidak lengkap.

## Perbaikan tanpa perubahan desain

1. Aturan murni `shared/reportActivityRemark.js` menjadi satu sumber untuk pratinjau browser maupun dua ekspor server. `server/api/_lib/reportActivityRemark.js` mere-ekspor fungsi tersebut, sehingga PDF/Excel tetap memakai output yang sama.
2. Komponen `src/features/admin/reports/AdminStudentReportPreviewPage.jsx` sekarang menampilkan `reportActivityRemark(activity)` di sel Keterangan lama. **Tidak ada penambahan kolom, perubahan CSS, perubahan font, margin, template, atau struktur PDF/Excel.**
3. Dua sumber catatan tidak kosong → `Absensi: ... | Akademik: ...`; jika satu kosong, tampilkan yang tersedia; jika identik, tampilkan sekali; jika keduanya kosong, UI tetap menampilkan tanda kosong `—`.
4. Tes `tests/report-keterangan-parity.test.mjs` memeriksa kelima variasi dan kesesuaian satu catatan contoh dari pemetaan jurnal → preview → PDF dan XLSX. Tes juga mengunci koneksi komponen React pada aturan bersama agar fallback lama tidak muncul kembali.
5. GitHub Actions `security-and-regression` dan `database-constraints` tetap dijalankan; build frontend harus sukses.

## Keamanan dan batasan

- Tidak mengubah schema, Supabase, data historis, hak akses, API, atau hasil draf yang telah diarsipkan.
- Penerbitan resmi, nomor sah, tanda tangan, portal/unduhan orang tua, dan pengiriman tidak diaktifkan.
- PR #3 tetap **DRAFT**; tidak merge ke `main` atau men-deploy Production.
- M-030 tetap prototipe arsip pengujian yang tidak terhubung ke tombol ekspor.
- Dokumen ini **bukan** persetujuan kebijakan akademik untuk aturan sesi/kehadiran, nilai sikap, semester, atau penerbitan laporan.

## Validasi manual yang dianjurkan

Pada Preview Admin Akademik dengan data siswa **fiktif**, pilih bulan dan siswa dengan kedua catatan berbeda pada satu entri jurnal. Pastikan kolom Keterangan pada layar memuat kedua catatan, lalu unduh PDF Draf serta Excel Draf dari arsip yang benar. Pastikan isinya konsisten dan tetap bertanda `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`. Pengujian ini tidak perlu mengakses data siswa sungguhan.
