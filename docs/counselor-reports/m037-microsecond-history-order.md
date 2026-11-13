# M-037 — Presisi mikrodetik pada urutan riwayat arsip

**Tanggal:** 25 Oktober 2026. **Lingkup:** PR #3 (Draft), `feat/counselor-report-foundation`.

## Masalah yang dicegah

Timestamp `created_at` di PostgreSQL dapat menyimpan hingga enam digit pecahan detik. `Date.parse()` JavaScript hanya mengembalikan milidetik; dua snapshot dengan `created_at` berbeda pada mikrodetik tetapi masih satu milidetik akan tampak sama. Bila UUID arsip mengurut terbalik terhadap waktu asli, pemeriksaan halaman M-036 bisa salah menerima atau menolak urutan arsip.

## Penguatan M-037

- Pada `studentReportDraftArchives.js`, `timestampMicros()` membandingkan timestamp dengan presisi mikrodetik menggunakan `BigInt`, termasuk representasi zona waktu berbeda yang menunjuk saat sama.
- Pengurutan tetap `created_at.desc,id.desc`; UUID menjadi pemecah timestamp **hanya bila timestamp sungguh sama sampai mikrodetik**.
- Cursor halaman menyimpan string timestamp asli dan tetap terikat pada ID siswa dan bulan; batas cursor diperiksa sebelum mengembalikan halaman.
- `report-draft-history.test.mjs` menguji dua timestamp dalam milidetik yang sama dan bentuk zona waktu `+07:00`/UTC.
- `postgrest-draft-history.test.mjs` **menulis 42 arsip sintetis** ke PostgreSQL/PostgREST lokal dengan timestamp `2026-10-24T06:12:18.123000+00:00` sampai `...123041+00:00`. Tes kemudian memuat 20 + 20 + 2 arsip, memverifikasi setiap ID unik serta kesesuaian **urutan mikrodetik aktual dari database**, bukan hanya perbandingan fungsi JS.

## Bukti CI

- Commit pemeriksaan integrasi: `75d3c5127d455bb9830ea7eeead1cd849247de70`.
- [Workflow pada commit — 2/2 job sukses](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40202100272).
- [Workflow pada PR — 2/2 job sukses](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40202104050).

Pengujian memakai **database sementara dan data fiktif**, bukan Supabase staging/Production. Tidak ada perubahan desain blanko, formula, ekspor PDF/Excel, struktur database, atau rilis untuk orang tua.

## Batas keputusan

M-037 menyatakan pagination riwayat arsip benar dalam pengujian otomatis. **M-037 bukan persetujuan penerbitan laporan resmi.** PR tetap Draft; pemeriksaan visual Microsoft Excel Print Preview untuk laporan panjang, otorisasi admin individual, kebijakan akademik dan tanda tangan, serta E2E browser tetap memerlukan keputusan/verifikasi terpisah.
