# M-029 — Audit visual nyata dan daftar keputusan akademik

**Tanggal:** 24 Oktober 2026. **Status:** `RELEASE_BLOCKED`.
**Lingkup:** hanya branch `feat/counselor-report-foundation`, PR #3 DRAFT; file contoh seluruhnya **fiktif**.

## Bukti yang benar-benar ditinjau

File sumber adalah artifact `jurnalgenius-draft-report-samples` hasil GitHub Actions M-028 pada run `40064921843`.

- PDF 24 KBM halaman 1: berhasil dirender, tetapi seluruh tabel, identitas siswa, dan penanda draf memakai huruf terlalu kecil untuk cetak biasa.
- PDF 100 KBM halaman 1 dan halaman 19: isi utama menempati sebagian kecil kertas Letter; halaman 19 menampung fragmen akhir lampiran. Banyak ruang kosong terlihat dan ukuran karakter kurang nyaman.
- PDF narasi panjang halaman 1 dan 3, serta PDF Unicode: ter-render tanpa kerusakan visual besar yang tampak pada thumbnail, tetapi font tetap kecil.
- XLSX 100 KBM: satu sheet `REPORT` dan struktur tabel tampak pada pratinjau worksheet yang dirender dari file asli menggunakan artifact_tool. **Ini bukan hasil Excel desktop Print Preview maupun cetakan fisik**.

## Audit ukuran huruf, berdasarkan PDF asli

Pengukuran membaca operasi teks / ukuran font dari PDF, bukan perkiraan gambar. Persentase dihitung terhadap jumlah glyph pada seluruh halaman, termasuk judul/footer.

| Data uji | Halaman PDF | Font terkecil | Glyph berukuran di bawah 6 pt |
|---|---:|---:|---:|
| 24 KBM normal | 1 | 4,20 pt | 98,6% |
| 100 KBM + lampiran | 19 | 4,15 pt | 97,6% |
| Narasi panjang | 3 | 4,20 pt | 98,9% |
| Unicode | 1 | 3,89 pt | 93,5% |

**Interpretasi:** validitas file, struktur halaman, dan kemampuan ekstraksi teks lulus; **keterbacaan visual belum disetujui**. Angka 6/7 pt adalah *trigger* internal audit untuk manusia, **bukan** ukuran minimum yang sudah diresmikan sekolah.

## Perubahan M-029

1. Tambah `tests/audit-report-readability.py` di CI untuk menghitung ukuran teks dalam PDF secara deterministik.
2. Hasil CI mengekspor `M029-visual-readiness/M029-readability-metrics.json`, `M029-review-checklist.md` dan galeri HTML `M029-review-gallery.html` (merujuk thumbnail gambar M-028).
3. Status laporan audit **selalu `RELEASE_BLOCKED`** sampai persetujuan manusia yang sah. CI dapat PASS karena pemeriksaan berhasil dilaksanakan, **tidak** otomatis menaikkan kesiapan rilis.
4. Tidak mengubah generator layout resmi: desain ulang harus dibahas bersama pihak sekolah, karena ukuran kolom, urutan bab, dan identitas blanko perlu disetujui.

## Daftar keputusan dan persetujuan yang belum selesai

| No | Keputusan | Otoritas yang perlu memberi keputusan | Status |
|---|---|---|---|
| 1 | Ukuran font minimal, margin, kertas, dan halaman laporan PDF | Akademik + pihak yang mengesahkan blanko | BELUM |
| 2 | Format ringkas vs detail pada 100 KBM; kebijakan lampiran 19 halaman | Akademik | BELUM |
| 3 | Formula jumlah kehadiran, entri jurnal/sesi, dan penanganan data kosong | Akademik | BELUM |
| 4 | Skala sikap A–D dan sumber verifikasi hasil | Akademik + konselor | BELUM |
| 5 | Kalender semester/tahun ajaran, deskripsi kelas dan status siswa | Akademik | BELUM |
| 6 | Nama/jabatan penandatangan, metode persetujuan, arsip rilis, dan kanal pengiriman orang tua | Pimpinan berwenang | BELUM |
| 7 | Excel 100 KBM + XLSX lampiran: Microsoft Excel desktop Print Preview, halaman berlebih, pemotongan border/teks, dan test printer nyata | Operator yang ditunjuk | BELUM |
| 8 | Hak akses admin akademik, konselor, orang tua, serta perlindungan data siswa | Admin akademik + penanggung jawab privasi | BELUM |

Tidak ada tanda tangan, tanggal persetujuan, ataupun nama pihak yang boleh diisi otomatis.

## Langkah M-030 yang disarankan

Buat **opsi layout cetak alternatif dalam mode DRAF**, bukan mengganti format blanko tanpa persetujuan:
- font tabel yang dapat terbaca dan tinggi baris sesuai, dengan distribusi KBM terukur per halaman;
- lampiran full-text yang mempertahankan semua sumber, tetapi memiliki font normal dan line-spacing jelas;
- perbandingan visual PDF A/B untuk 24 dan 100 KBM, serta analisis jumlah halaman sebelum desain dipilih;
- tetap semua halaman `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`; tidak menambahkan stempel, tanda tangan, atau penomoran resmi.

**Pembatas tetap:** tidak mengubah Supabase Production, tidak melakukan merge `main`, tidak menayangkan atau menerbitkan laporan resmi, tidak memakai data murid nyata tanpa otorisasi.
