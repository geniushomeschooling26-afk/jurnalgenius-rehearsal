# M-028 — QA tata letak cetak PDF dan Excel (data fiktif)

Tanggal: 24 Oktober 2026. Lingkup: branch `feat/counselor-report-foundation`, Preview saja.

## Hasil pengujian otomatis

CI verifikasi (2/2 job PASS): https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40064827928

- `tests/report-print-boundaries.test.mjs` menguji batas jumlah aktivitas 0, 1, 24, 25, 67, 68, dan 100. Setiap penanda materi muncul tepat satu kali, urut, dengan seluruh halaman bernomor sesuai jumlah halaman, tanda tangan hanya pada halaman utama, dan klasifikasi `DRAF INTERNAL - TIDAK UNTUK ORANG TUA` pada setiap halaman.
- Kasus 100 KBM dengan materi panjang serta catatan konselor terverifikasi diuji untuk memastikan lampiran menyimpan penanda awal dan akhir, dan catatan konselor `submitted` tidak ikut diekspor.
- `tests/verify-report-print-layout.py` menjalankan `pdfinfo`, `pdftotext -bbox-layout`, dan `pdftoppm` pada berkas PDF fiktif yang dibuat CI: ukuran halaman Letter, kotak batas kata tidak keluar kertas, teks DRAF dan nomor halaman dapat diekstrak dari setiap halaman, gambar halaman pertama/terakhir dibuat sebagai pratinjau.
- Pemeriksaan OOXML Excel memastikan hanya satu worksheet `REPORT`, area cetak B2:P berisi seluruh materi/lampiran, orientasi portrait A4 (sesuai pengaturan generator Excel), `fitToWidth=1`, `fitToHeight=0`, repeating footer DRAF, tinggi baris terbatas, merge tidak melampaui area cetak, tanpa formula aktif.

## Temuan kuantitatif

| Fixture fiktif | Halaman PDF yang berhasil dirender | Akhir area cetak XLSX |
| --- | ---: | --- |
| Dasar 24 KBM | 1 | P87 |
| 100 KBM + uraian lengkap | 19 | P163 |
| Lampiran narasi panjang | 3 | P205 |
| Teks materi lebih dari 32.767 karakter | Tidak dibuat sebagai PDF pada fixture ini | P465 |
| Karakter Latin Unicode | 1 | Tidak dibuat sebagai XLSX terpisah |

Keluaran CI menyimpan PNG **halaman pertama dan terakhir** tiap PDF sebagai `M028-print-thumbnails/`, bersama seluruh sampel fiktif di artifact `jurnalgenius-draft-report-samples` selama 7 hari. Melihat PNG itu masih memerlukan tinjauan visual manusia.

## Ruang lingkup yang belum dapat dianggap selesai

1. **Microsoft Excel desktop Print Preview dan hasil cetak printer nyata belum diuji.** Validasi OOXML memeriksa konfigurasi dan cakupan, bukan reproduksi fisik halaman Excel.
2. Pengujian ini memverifikasi tidak ada teks di luar batas kertas PDF; **belum membuktikan secara visual** bahwa border, label, dan ukuran teks 100 KBM sudah nyaman dibaca oleh orang tua.
3. Laporan 100 KBM yang memiliki uraian panjang menghasilkan banyak halaman lampiran (19 PDF). Keputusan apakah semua detail harus dikirim dalam bentuk demikian belum disetujui pihak akademik.
4. Belum ada persetujuan resmi kehadiran per sesi, nilai aspek sikap A–D, semester, penandatangan, nomor dokumen sah, akses orang tua, atau retensi arsip.
5. Tidak ada perubahan Supabase staging/production, penerbitan dokumen sah, ataupun merge ke `main`. PR #3 tetap **DRAFT**.

## Langkah verifikasi manusia

Unduh artifact di halaman Actions CI yang ditautkan. Tinjau PNG halaman pertama/terakhir PDF 100 KBM dan lampiran, kemudian buka `QA-100-KBM-REPORT.xlsx`, `QA-LAMPIRAN-REPORT.xlsx`, dan `QA-OVER32K-REPORT.xlsx` di **Microsoft Excel Print Preview**. Periksa potongan teks/border, pembagian halaman, footer DRAF, jumlah halaman kosong, serta kenyamanan ukuran font. Jangan gunakan data siswa sungguhan untuk pengujian.
