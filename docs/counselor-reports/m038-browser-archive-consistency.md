# M-038 — Konsistensi arsip pada klien browser (staging QA)

**Tanggal:** 26 Oktober 2026. **Status:** PASS regresi otomatis (bukan PASS browser login nyata). **Lingkup:** PR #3 Draft, branch `feat/counselor-report-foundation`, data pengujian sintetis.

## Fokus

Melanjutkan M-034 sampai M-037 tanpa mengubah desain blanko awal PDF/Excel. Periksa bahwa daftar arsip, pagination, perpindahan siswa/bulan, dan unduhan internal tidak mencampurkan konteks atau menerima balasan jaringan yang terlambat.

## Penguatan yang diterapkan

1. `src/features/admin/reports/archiveSelectionGuard.js`: maksimum **20 arsip per respons**; checksum duplikat maupun ID duplikat dalam satu halaman ditolak; urutan `createdAt.desc,id.desc` diperiksa juga oleh browser dengan **presisi mikrodetik**, sehingga berbeda mikrodetik dalam satu milidetik tidak dianggap seri.
2. `appendArchiveHistoryPage()`: memeriksa urutan seluruh arsip yang sudah tampil dan melarang halaman baru yang melompat ke waktu lebih baru, tumpang tindih, memiliki hash berulang, atau salah siswa/bulan.
3. `DraftArchivesPanel.jsx`: bila `hasMore=true`, respons harus mengandung **tepat 20 entri**. Halaman lanjutan tak lengkap ditolak agar daftar tidak tampak sukses saat respons sebenarnya inkonsisten. Perilaku pemilihan A→B→A, pembatalan tugas, dan proteksi pesan unduh tetap berlaku.
4. `draftArchiveDownload.js`: membatalkan payload PDF/XLSX sebelum, di tengah, dan sesudah pembacaan response jika `AbortSignal` telah batal, termasuk bila implementasi fetch mengabaikan sinyal.
5. `tests/report-draft-browser-consistency.test.mjs`: membuktikan penggabungan **43 arsip sintetis sebagai 20/20/3**, pemisahan siswa/bulan, timestamp offset UTC/WIB, checksum ganda, urutan silang-halaman yang salah, A→B→A, serta export fetch terlambat setelah abort. Tes diwajibkan dalam CI `.github/workflows/counselor-security.yml`.

## Bukti otomatis

- Commit implementasi dan tes CI: `c3410fc6ab1901c247f17b39911855dbf0cadb10`.
- [Workflow PR M-038](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40264496607) — `security-and-regression` dan `database-constraints` **PASS 2/2**.
- Preview READY pada commit yang sama: https://jurnalgenius-jbja5mw8k-geniushomeschooling26-afks-projects.vercel.app/admin .

## QA browser staging — masih perlu bukti manual

Tidak ada browser interaktif dengan sesi Admin Akademik yang dijalankan untuk M-038. Jangan menganggap tes Node.js sebagai E2E di browser, atau menganggap staging sudah memiliki 43 arsip. Untuk pemeriksaan melalui UI menggunakan **siswa fiktif**:

1. Masuk ke Preview terbaru, login Admin lalu Admin Akademik. Pilih **Siswa Fiktif A / Oktober 2026**, buka **Arsip Draf & Ekspor Internal**, lalu cocokkan siswa/bulan dan keterangan DRAF INTERNAL.
2. Berpindah A→B→A dan Oktober→September→Oktober dengan cepat. Pastikan daftar, sukses/error message, dan tombol unduh tidak muncul dalam konteks siswa/bulan yang salah.
3. Bila fixture staging memang menyediakan lebih dari 20 arsip fiktif pada siswa/bulan yang sama, klik **Muat Arsip Sebelumnya** hingga akhir. Pastikan 20/20/sisa, seluruh ID unik, dan urutan waktu menurun. **Jangan menambah puluhan arsip staging hanya untuk tes tanpa izin pengelola staging**; simulasi CI telah memenuhi pengujian jumlah besar.
4. Dari satu arsip fiktif terpilih, unduh PDF dan Excel. Pastikan label DRAF INTERNAL, satu sheet REPORT, dan file bukan respons JSON/HTML. Ulangi setelah memilih siswa atau bulan lain, dan pastikan file lama tidak tersimpan akibat respons terlambat.
5. Catat commit, URL Preview, tanggal/jam, akun **peran** (tanpa mencatat password/cookie), skenario yang dijalankan, dan hasil PASS/FAIL. Ambil screenshot hanya dari data fiktif; jangan unggah data anak nyata ke log/artifact publik.

## Batas rilis

**M-038 PASS otomatis, E2E browser nyata PENDING.** Tidak ada migrasi, penulisan Supabase staging/Production, perubahan desain PDF/Excel, akses orang tua, atau merge ke `main`. PR #3 tetap DRAFT. Perlu persetujuan kebijakan akademik, pemeriksaan cetak Microsoft Excel untuk laporan panjang, dan audit identitas/otorisasi sebelum penerbitan resmi.
