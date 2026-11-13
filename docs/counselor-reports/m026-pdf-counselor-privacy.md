# M-026 — Privasi catatan konselor pada PDF dan regresi lintas-format

Tanggal: 24 Oktober 2026. Hanya pada branch `feat/counselor-report-foundation` dan Vercel Preview, belum Production.

## Temuan

Generator Excel sudah membatasi catatan konselor hanya saat `counselor.status === 'verified'`. Generator PDF sebelumnya langsung memakai `snapshot.counselor`, baik di kotak D. Catatan Konselor maupun pada halaman lampiran teks panjang. Status `draft`, `submitted` atau `revision_requested` dari snapshot lama berisiko terbaca di ekspor PDF, meskipun sumber preview normal telah memfilter status terverifikasi.

## Perbaikan

- `server/api/_lib/reportDraftPdf.js`: PDF sekarang mengambil catatan konselor hanya jika status persis `verified`. Dua jalur diterapkan: isi pada halaman utama dan lampiran narasi penuh.
- `tests/report-draft-formats.test.mjs`: regresi membandingkan PDF dan XLSX untuk status draft/submitted/revision_requested/tidak ada, memeriksa marker narasi pribadi tidak muncul, termasuk ketika ada lampiran KBM sah yang panjang.
- Kasus `verified` memastikan awal dan akhir catatan konselor panjang tetap tersedia lengkap di lampiran, bukan terhapus oleh pembatasan status.
- Tidak ada perubahan blanko Excel, aturan penghitungan kehadiran, RLS, database, sesi, maupun fitur penerbitan.

## Validasi

Pengujian berjalan melalui workflow `Counselor security checks` pada push ke branch. Jalur PDF hanya boleh menggunakan data fiktif untuk QA. Status CI final harus diperiksa pada Actions setelah commit ini.

## Batasan yang tetap berlaku

- Pengganti karakter non-ASCII pada font Helvetica di PDF **belum** diperbaiki. PDF Unicode tertanam masih menjadi syarat yang belum terpenuhi.
- Preview Excel 100 KBM dan lampiran tetap memerlukan tinjauan visual di Microsoft Excel Print Preview.
- Aturan kehadiran resmi, skala sikap, semester, identitas penandatangan, nomor dokumen, dan kanal pengiriman orang tua masih menunggu persetujuan tertulis pihak sekolah.
- PR #3 tetap DRAFT. Tidak ada merge ke `main`, perubahan Supabase Production, penerbitan resmi, atau pengiriman data sekolah.
