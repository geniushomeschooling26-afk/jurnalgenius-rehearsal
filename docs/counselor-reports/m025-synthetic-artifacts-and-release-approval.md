# M-025 — QA volume tinggi & keputusan sebelum penerbitan laporan resmi

Tanggal: 24 Oktober 2026. Berlaku hanya untuk **Preview** branch `feat/counselor-report-foundation` dan data fiktif.

## 1. Hasil teknis yang perlu dibedakan

- **Pengujian otomatis**: keamanan role dan arsip, generator satu-sheet `REPORT`, teks panjang, 100 kegiatan dan validasi OOXML/PDF.
- **Pemeriksaan visual pengguna**: sebelumnya sudah PASS untuk satu laporan siswa fiktif dengan satu kegiatan. Ini **bukan** bukti tampilan 100 KBM atau lampiran panjang di Microsoft Excel.
- **Penerbitan resmi**: **BELUM DIIZINKAN**. Fitur nomor dokumen resmi, tanda tangan digital, publikasi, unduhan orang tua dan pengiriman pesan/email tidak boleh diaktifkan hanya karena tes otomatis lulus.

## 2. Paket file uji M-025 (100% sintetik)

GitHub Actions pada setiap push branch menjalankan `tests/generate-report-fixture.mjs`, kemudian validasi ZIP/OOXML dan PDF lewat `tests/validate-report-fixture.py`. Semua file berada di artifact `jurnalgenius-draft-report-samples`, dan dapat diunduh dari tab **Actions → Counselor security checks → Artifacts**.

- `CONTOH-DRAF-JurnalGenius.xlsx/pdf`: baseline 24 KBM biasa
- `QA-100-KBM-REPORT.xlsx/pdf`: 100 kegiatan, urutan NO 1..100, bagian B/C/D bergeser, catatan benar untuk siswa fiktif QA-100
- `QA-LAMPIRAN-REPORT.xlsx/pdf`: materi, keterangan, deskripsi sikap dan saran sangat panjang
- `QA-OVER32K-REPORT.xlsx`: materi lebih dari 32.767 karakter; Excel harus menggunakan lampiran **di sheet REPORT yang sama**, tanpa kehilangan karakter
- `QA-SISWA-B-REPORT.xlsx`: siswa B fiktif terpisah, untuk membandingkan data dengan siswa QA-100
- `README-DATA-FIKTIF.txt`: keterangan keamanan contoh

Khusus PDF dengan 100 kegiatan, teks MATERI/KETERANGAN yang tidak muat dalam satu baris tidak boleh dipaksa menjadi dua baris berukuran sangat kecil; **tabel berisi referensi `LAMPIRAN #N`**, dan seluruh teks sumber tersedia di halaman lampiran. PDF baseline 24 kegiatan biasa tetap satu halaman, sesuai kebijakan report internal sebelumnya.

Semua file memakai klasifikasi `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`, tanda tangan hanya garis/label. Tidak ada data asli siswa, guru, wali atau konselor. Artifact otomatis kadaluarsa setelah 7 hari.

## 3. Keputusan akademik yang BELUM DISETUJUI

| Keputusan yang dibutuhkan | Status | Pemilik keputusan |
|---|---|---|
| Apakah kehadiran dihitung per entri jurnal siswa atau jumlah sesi belajar yang unik? | **PENDING**; saat ini per entri jurnal, diberi label jelas | Admin akademik |
| Apakah status Skype/Independence merupakan bentuk kehadiran resmi? Dari tabel jurnal saat ini belum ada | **PENDING**; tidak boleh ditampilkan seolah diukur | Admin akademik |
| Arti enam nilai aspek sikap A–D, periode pengukuran, dan bolehkah kosong | **PENDING** | Admin akademik + konselor |
| Definisi periode semester, tahun ajaran, kelas/tingkat dan wali kelas | **PENDING**; tidak mengarang dari nama siswa | Admin akademik |
| Syarat catatan konselor `verified`, siapa yang memverifikasi, dan apa yang terjadi saat revisi setelah verifikasi | **PENDING** | Konselor + admin akademik |
| Siapa yang berwenang menandatangani dan apakah menggunakan tanda tangan basah atau elektronik | **PENDING**; area tanda tangan tetap kosong | Pimpinan sekolah |
| Format nomor dokumen, tanggal pengesahan, cap sekolah dan prosedur koreksi laporan | **PENDING** | Pimpinan sekolah |
| Persetujuan orang tua, kanal pengiriman, siapa yang boleh melihat laporan siswa, keamanan tautan, dan retensi arsip | **PENDING** | Pimpinan sekolah + penanggung jawab data |

**Jangan mengambil PENDING sebagai persetujuan tersirat.** Keputusan sekolah baru berlaku sesudah dicatat dan ditandatangani pihak terkait.

## 4. Gerbang sebelum fitur penerbitan bisa dirancang

1. Uji visual **Microsoft Excel Print Preview** untuk QA 100 KBM dan QA-LAMPIRAN: cek border, teks/merge, warna, page breaks, header DRAF di setiap lembar, konsistensi tanda tangan dan tidak ada lembar kosong atau sel terpotong.
2. Uji PDF >24 dan lampiran panjang: catatan lengkap, nomor halaman berurutan, sumber teks tidak hilang.
3. Persetujuan definisi kehadiran, nilai sikap, periode, dan peran penanda tangan secara tertulis.
4. Uji penerapan aturan akses setelah tiap pergantian role / logout, termasuk siswa B tidak melihat siswa A.
5. Desain alur penerbitan **terpisah** dengan audit yang tidak dapat dihapus dan penyimpanan revisi, tanpa memakai data staging.
6. Uji end-to-end pada lingkungan terisolasi serta lakukan peninjauan keamanan dan privasi sebelum keputusan perubahan Production.

## 5. Batas keamanan

- PR #3 tetap **DRAFT** di branch `feat/counselor-report-foundation`.
- Jangan merge ke `main`, deploy Production, menulis/memigrasi Supabase Production `qsrkbfxhlhmwsekwcxkx`, mengakses Google Sheets sekolah lewat Preview, atau mengirim laporan kepada orang tua.
- Data QA hanya fiktif. Arsip siswa yang sudah dibuat tidak perlu dimutasi untuk mendapatkan layout generator yang diperbarui; file baru dihasilkan saat tombol Unduh diklik.
