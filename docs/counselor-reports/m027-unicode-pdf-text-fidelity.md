# M-027 — Unicode PDF tertanam dan uji ekstraksi teks

Tanggal: 24 Oktober 2026. Scope hanya branch Preview `feat/counselor-report-foundation`; **bukan persetujuan penerbitan resmi**.

## Masalah sebelumnya

Generator PDF menggunakan font standar Helvetica dengan konversi ASCII:
- diakritik seperti `é` bisa dihilangkan;
- tanda baca tipografis seperti `–`, `—`, `“”` menjadi `?`;
- PDF masih dapat terlihat normal tetapi berbeda dari teks sumber, termasuk pada halaman lampiran.

## Implementasi M-027

1. PDF kini menyertakan dua program font **Cantarell Regular** dan **Cantarell Bold** (SIL OFL 1.1) secara offline. Program dan izin redistribusi tersimpan sebagai `server/api/_lib/reportUnicodeFontData.js` serta `docs/counselor-reports/CANTARELL-OFL.txt`. Tidak ada dependensi npm, permintaan jaringan runtime, atau penggunaan font server secara implisit.
2. `server/api/_lib/reportUnicodeFont.js` membaca cmap/hmtx font TrueType, menghitung lebar glyph, membentuk font PDF Type0 (`Identity-H`), `CIDToGIDMap`, `FontFile2` tertanam, dan `ToUnicode` CMap per dokumen. Penyalinan/pencarian teks tidak bergantung pada perkiraan ASCII.
3. `server/api/_lib/reportDraftPdf.js` memakai font tersebut di seluruh bagian A–D, identitas siswa, klasifikasi setiap halaman, tanda tangan kosong, dan lampiran panjang. Format kertas dan ukuran blanko tetap Letter.
4. Bila sebuah karakter tidak ada dalam font, ekspor ditolak dengan kode `REPORT_PDF_UNSUPPORTED_UNICODE_U+XXXX`, **bukan** secara diam-diam diganti menjadi `?`. Tidak ada informasi siswa yang disubstitusi tanpa pemberitahuan.
5. Tes `tests/pdf-text-extract.mjs` mengurai pemetaan CID→Unicode secara independen dari encoder; `tests/validate-report-fixture.py` melakukan pemeriksaan serupa dan, saat tersedia, memeriksa keluaran alat pembaca PDF `pdftotext`.
6. Fixture baru `QA-UNICODE-REPORT.pdf` memakai data siswa **fiktif** dengan nama `José – Célina`, wali `Ibu Dörte`, mapel `Bahasa Indonesia – Étika`, serta kutipan tipografis dan aksen pada materi dan konselor.

## Batas dukungan

Cantarell diuji untuk aksara Latin dan Latin extended yang dipakai fixture, diakritik dan tanda baca tipografis (contoh `é`, `ö`, `ñ`, `–`, `—`, `“`, `”`). Font ini **bukan** font semua bahasa. Simbol `№`, aksara CJK, emoji dan karakter lain di luar cmap belum ditangani; saat ini mereka diblokir secara eksplisit. Pencetakan bahasa kompleks (shaping) dan fallback multi-font perlu milestone terpisah bila diperlukan. PDF yang mengalami error glyph tidak akan tersedia; alternatif sementara untuk pengguna internal adalah XLSX DRAF.

## Validasi & larangan

- CI wajib lulus job `security-and-regression` (unit, Unicode-to-text, PDF+XLSX, build) serta `database-constraints`.
- Pengujian visual hasil render dan keterbacaan cetak di Microsoft Excel untuk 100 KBM **masih perlu konfirmasi manual**.
- M-026 (hanya konselor verified yang masuk PDF+XLSX) tetap wajib lulus.
- Semua report tetap `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`; tidak ada signature nyata, penomoran laporan sah, pengiriman ke wali murid, perubahan data Production, atau merge ke `main`.
- Persetujuan kebijakan sekolah (kehadiran per sesi, semester/tahun ajaran, penilaian sikap A–D, verifikasi, penanda tangan dan kanal orang tua) **belum diperoleh**.
