# M-055 — Riwayat Arsip dan Peringatan Versi Konselor yang Berubah

**27 Oktober 2026 — branch `feat/counselor-report-foundation`, PR #3 tetap DRAFT.**

## Masalah yang dicegah

Setelah M-053 laporan konselor berstatus `submitted` langsung masuk dalam **pratinjau internal laporan orang tua**. M-054 membuat kandidat perbaikan oleh konselor: `submitted` → `draft` → `edit` → `submitted` tanpa verifikasi Admin Akademik. Namun arsip draf PDF/Excel adalah snapshot **immutable**. Arsip lama yang dibuat sebelum laporan konselor ditarik, saat koreksi berlangsung, atau sebelum laporan terbaru dikirim ulang bisa memuat informasi konselor yang sudah **bukan sumber terkini**. Arsip seperti itu tidak boleh diam-diam diperlakukan sebagai laporan mutakhir.

## Perubahan implementasi M-055

Tidak menambah atau memigrasikan tabel Supabase; kode menggunakan **ID dan versi konselor yang telah ada pada snapshot**, serta status/versi laporan konselor saat ini pada satu pembacaan PostgreSQL yang terikat siswa dan bulan.

1. `server/api/_lib/counselorArchiveFreshness.js`: membandingkan metadata catatan konselor tersimpan dengan sumber terkini: ID laporan, versi dan status. Query hanya mengambil `id,student_id,report_month,status,version`, **tidak membaca atau mengirim ulang** deskripsi perilaku, saran atau data wali. Respons DB harus cocok dengan siswa dan bulan yang diturunkan dari arsip tervalidasi; respons salah siswa, status tidak dikenal, banyak row dan database tidak tersedia menyebabkan kegagalan tertutup.
2. `server/api/admin/report-draft-archives/[id].js`: GET tanpa parameter tetap berfungsi seperti sebelumnya. GET dengan `checkFreshness=1` mengharuskan **sesi Admin Akademik yang sudah berlaku**, rate limiter, dan validasi keutuhan checksum snapshot terlebih dahulu, lalu mengembalikan hanya metadata arsip dan status kesesuaian konselor. Snapshot dan teks sensitif **tidak ikut respons khusus ini**.
3. `src/features/admin/reports/archiveCounselorCurrency.js`: pemeriksaan bentuk respons, pembatasan siswa/bulan/ID/hash, label berbahasa Indonesia dan penentuan kapan peringatan arsip historis diperlukan.
4. `src/features/admin/reports/DraftArchivesPanel.jsx`: tombol **Periksa Versi Konselor** per arsip, pesan status, dan pemeriksaan ulang **sesaat sebelum setiap unduhan PDF maupun Excel**. Jika status sudah berbeda/ditarik/tidak dapat dipastikan, pengguna mendapat peringatan dan konfirmasi bahwa file hanya arsip **DRAF INTERNAL**, bukan isi terbaru. Jika permintaan pemeriksaan gagal, unduhan tidak dimulai. Permintaan lama dibatalkan ketika siswa/bulan dipindah (termasuk A→B→A), untuk mencegah silang-data. Kode tidak mengubah file PDF/Excel maupun snapshot arsip di database.

## Interpretasi status

| Status | Makna | Tindakan |
|---|---|---|
| `current` | Versi dan ID catatan konselor tersimpan sama dengan catatan terkini yang sudah dikirim | Tampilkan sesuai **komponen konselor saja**, bukan jaminan keseluruhan rapor sah |
| `withdrawn` | Sumber konselor berstatus `draft` atau `revision_requested`; catatan pernah ditarik untuk koreksi | Peringatan bahwa arsip lama mungkin menampilkan isi yang sudah ditarik |
| `outdated` | Catatan konselor baru dikirim dengan ID/versi berbeda, atau arsip dibuat ketika belum ada catatan terkirim | Peringatan bahwa perlu pratinjau/snapshot baru |
| `source_missing` | Arsip pernah memuat catatan terkirim tetapi sumbernya tidak ditemukan | Peringatan konservatif; telusuri riwayat |
| `unknown` | Snapshot arsip lama tidak memiliki ID atau nomor versi yang bisa diverifikasi | Jangan menyatakan mutakhir; perlu pemeriksaan manual |
| `no_report` | Arsip tidak memuat catatan konselor dan sumber terkini juga tidak memiliki laporan | Bukan versi kedaluwarsa; laporan tetap mungkin belum lengkap |

**Peringatan bukan fitur penerbitan/penggantian resmi** dan tidak menjamin hasil tidak berubah antara pemeriksaan dan unduhan (TOCTOU). Pengguna masih bisa mengunduh arsip lama untuk kebutuhan **riwayat internal**, setelah konfirmasi. Ekspor langsung melalui endpoint unduh tetap berstatus **DRAF INTERNAL**, sehingga kebijakan penerbitan resmi dan kontrol akses aktual tetap diperlukan.

## Pengujian

- `tests/m055-counselor-archive-currency.test.mjs`: status tepat, versi lama/tarik/perubahan baru, pelaporan tanpa teks PII, respons palsu atau lintas siswa/bulan, peringatan UI, larangan menampilkan snapshot di API khusus.
- `tests/m055-archive-freshness-route.test.mjs`: sesi tidak sah ditolak tanpa pembacaan, GET biasa tetap kompatibel, GET dengan pemeriksaan mengembalikan metadata saja, integritas checksum diuji sebelum query, pembacaan DB gagal atau hasil lintas siswa ditolak.
- `tests/postgrest-m055-counselor-archive-currency.test.mjs`: PostgREST nyata pada **PostgreSQL sekali pakai** dengan siswa fiktif. Snapshot lama dibuat ketika laporan terkirim v2, sumber ditarik menjadi draft v3, diedit v4, dikirim ulang v5. Arsip v2 dinyatakan `withdrawn` selama koreksi, menjadi `outdated` setelah kirim ulang; arsip yang dibuat selama koreksi juga dinyatakan kedaluwarsa; snapshot baru v5 `current`. Ketiga row arsip dan checksum aslinya diverifikasi tidak berubah. Permintaan anonim tetap ditolak.
- CI menjalankan seluruh regresi laporan, batas akses, PDF/XLSX dan operasi akademik M-001–M-054 bersama tes M-055.

## Batas aktivasi

- Status hanya menyatakan **kesesuaian komponen konselor** terhadap satu pembacaan status saat ini; bukan verifikasi kelengkapan jurnal, aspek sikap atau biodata.
- Halaman arsip masih berada di **branch pengembangan/Preview**. Alur koreksi M-054 tetap **kandidat nonaktif**, sehingga tombol tarik kembali konselor belum tersedia untuk pengguna sebenarnya.
- Penerbitan resmi, penggunaan identitas staf individual dan perizinan per siswa yang nyata, kebijakan koreksi/arsip setelah laporan diterima orang tua serta QA aplikasi menyeluruh masih menunggu persetujuan sekolah.
- PR tetap Draft, tidak ada migrasi Supabase staging/Production, data siswa asli tidak disentuh, tidak merge main, tidak mengaktifkan login baru, tidak ada Production deployment/publikasi laporan, dan **blanko PDF/Excel asli tetap sama**.
