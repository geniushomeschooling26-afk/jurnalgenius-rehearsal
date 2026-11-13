# M-030 — Prototipe PDF lebih terbaca (pembandingan A/B, belum resmi)

Tanggal 24 Oktober 2026. Branch Preview `feat/counselor-report-foundation`.
**Status: IMPLEMENTED AS CANDIDATE, `RELEASE_BLOCKED`.** Tidak ada persetujuan sekolah atau perubahan jalur unduh resmi.

## Apa yang dibuat

1. `server/api/_lib/reportReadableDraftPdf.js` menghasilkan PDF **alternatif** 8,5–14 pt pada kertas Letter, judul/section jelas, setiap materi/keterangan lengkap, daftar KBM dipaginasi otomatis, footer DRAF pada semua halaman.
2. Semua data sumber dibaca dari snapshot internal yang sama. Nama, NIS, bulan, data wali, setiap sesi/mata pelajaran/guru/tanggal/kehadiran/materi/keterangan, catatan kehadiran dan aspek sikap tetap ada; counselor hanya dicetak jika `status === 'verified'`.
3. Font PDF memakai mesin Unicode lokal M-027 dan serializer rendah `serializeDraftPdfStreams` yang dipakai generator lama. Mesin dan output resmi lama tidak diganti, dan modul alternatif **tidak dihubungkan ke endpoint, tombol unduh resmi, atau kanal wali murid**.
4. Penanda `DRAF INTERNAL - TIDAK UNTUK ORANG TUA` dan nomor halaman dicetak di setiap halaman. Tidak membuat nama atau tanda tangan kepala sekolah/konselor.
5. Tes memastikan pengamanan `internal_preview`, `finalized=false`, `issuable=false`; status konselor belum verified tetap privat bahkan pada dokumen multipage; materi/keterangan/Unicode tidak terpotong.

## Hasil uji otomatis berkas sungguhan

Hasil dari Poppler `pdfinfo` dan `pdftotext -bbox-layout`, plus audit ukuran huruf yang dibaca langsung dari operasi teks PDF:

| Data sintetis | PDF blanko sekarang | PDF alternatif M-030 | Ukuran huruf terkecil versi baru |
| --- | ---: | ---: | ---: |
| 24 KBM | 1 halaman | 6 halaman | 8,5 pt |
| 100 KBM | 19 halaman | 22 halaman | 8,5 pt |
| Catatan panjang | 3 halaman | 4 halaman | 8,5 pt |
| Nama/teks Unicode | 1 halaman | 2 halaman | 8,5 pt |

Semua font yang digunakan prototipe paling sedikit 8,5 pt. Tes area teks dan nomor halaman lulus. **Halaman yang bertambah tidak otomatis lebih baik**; sekolah harus menilai kecukupan biaya/kertas dan ruang tanda tangan, serta memilih rincian apa yang dapat dipindahkan ke lampiran sesuai kebijakan akademik. Tanda tangan tetap kosong.

## Bukti dan cara review

- Artifact GitHub Actions: `jurnalgenius-draft-report-samples`, termasuk PDF prototipe `M030-READABLE-24-KBM.pdf`, `M030-READABLE-100-KBM.pdf`, `M030-READABLE-LONG-APPENDIX.pdf`, `M030-READABLE-UNICODE.pdf`.
- File `M030-readable-comparison/M030-A-B-print-comparison.json` menyimpan data ukuran huruf/jumlah halaman.
- File `M030-readable-comparison/M030-A-B-visual-gallery.html` memberi perbandingan halaman pertama A/B 24, 100, catatan panjang dan Unicode. Thumbnail halaman pertama dan terakhir disimpan di folder yang sama.
- Pemeriksaan manual perlu melihat versi print-to-paper 100% dan memeriksa hierarki informasi, konteks konten, label, keterbacaan, serta kepatuhan terhadap blanko sekolah.

## Keputusan yang **belum** diberikan

- [ ] Sekolah memilih apakah desain baru boleh menjadi alternatif final atau tetap menggunakan blanko rapat; juga menetapkan minimal ukuran huruf yang dapat dibaca.
- [ ] Sekolah menentukan jumlah halaman wajar untuk 24/100 KBM, kebijakan lampiran, dan apakah bentuk ringkasan bulanan diperbolehkan.
- [ ] Operator melakukan uji Microsoft Excel desktop Print Preview dan printer nyata.
- [ ] Akademik memutuskan semester, tahun ajaran, kehadiran per sesi, sumber aspek sikap A–D, format/otorisasi tanda tangan dan verifikasi.
- [ ] Pimpinan mengotorisasi distribusi kepada orang tua dan perlindungan data.

**Tidak mengubah Production Supabase, tidak merge ke main, tidak mengeluarkan laporan sah, tidak mengirim kepada wali murid, dan tidak menggunakan siswa nyata sebagai fixture.**

## Langkah berikutnya (M-031, jika dilanjutkan)

Tinjau bersama pihak sekolah. Jika mayoritas informasi KBM memerlukan ringkasan yang ringkas, buat varian layout tambahan (mis. ringkasan kegiatan per halaman dengan rincian detail tetap utuh dalam lampiran) untuk dibandingkan tanpa menurunkan ukuran font atau menghilangkan sumber teks.
