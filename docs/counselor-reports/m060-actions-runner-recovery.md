# M-060 — Triage Runner CI dan Pemeriksaan Statik Kandidat M-058/M-059

**27 Oktober 2026 — Branch pengembangan `feat/counselor-report-foundation`. PR #3 wajib tetap Draft.**

## Temuan berdasarkan bukti

- GitHub Actions untuk head PR sebelumnya `e57c0269e0dbe64bbe14c058b8852911c5bfcd3d` pada run `40459605009` (dan `40459600053`) berstatus `failure` untuk kedua job **tanpa runner**: `runner_id=0`, `runner_name=""`, `steps=[]`, label yang diminta `ubuntu-latest`. Kegagalan ini terjadi sebelum npm, Python, SQL, PostgREST, atau Docker berjalan. **Tidak ada dasar untuk menyatakan uji database M-058/M-059 lulus/gagal.**
- Rerun sebelumnya juga berhenti sebelum penugasan runner. Penyebab pasti masih membutuhkan pemeriksaan anotasi UI Actions dan pengaturan akun pemilik repository. Batas pemakaian/billing GitHub atau pembatasan Actions hanyalah kemungkinan, belum diagnosis final.
- Status Vercel pernah menunjuk `?upgradeToPro=build-rate-limit` pada satu commit, tetapi deployment Preview pada head `e57c026...` kemudian terbukti `READY`. Batas Vercel terpisah dari masalah runner GitHub. **Jangan aktifkan biaya, langganan, atau upgrade apa pun otomatis.**

## Perbaikan yang disimpan pada branch

- `tests/postgrest-m059-student-gates.test.mjs`: memperketat uji *negative control* penulis yang belum mengikuti gate. Sebelumnya cukup menerima HTTP 204, yang tidak membuktikan row benar-benar diperbarui. Sekarang request memakai `Prefer: return=representation`, harus mendapat HTTP 200 beserta baris `student_id` yang tepat dan **nama siswa A yang benar-benar berubah**. Penulis kooperatif siswa A masih harus terblokir, sementara siswa B tetap dapat menulis. Ini membuktikan prototipe kooperatif **belum aman sebelum semua penulis mengadopsi gate**.
- Pemeriksaan sintaks berbasis parser JavaScript terhadap kandidat sumber `studentReportDraftArchives.js`, `reportSourceStability.js`, tes PostgREST M-058/M-059 serta isolasi M-058 menghasilkan parsing berhasil (import ESM disisihkan saat pemeriksaan, sehingga ini **bukan** eksekusi `node --test`). Tidak ada klaim tes SQL telah berjalan.
- Instruksi keselamatan tetap berlaku: fungsi M-058/M-059 hanya dalam `tests/fixtures`, tidak diimpor handler aktif, tidak ada migrasi Supabase sekolah maupun laporan orang tua yang diterbitkan.

## Cara pemulihan tanpa menyentuh data sekolah

1. Pada akun pemilik GitHub buka [run Actions terakhir](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40459605009), buka kedua job, dan baca kotak galat di bagian atas **sebelum runner berjalan**, termasuk anotasi jika ada.
2. Periksa apakah GitHub Actions untuk repository aktif dan budget/usage akun pemilik di **GitHub → Settings → Billing and licensing → Budgets and alerts** atau **Actions usage**. Jangan mengubah metode pembayaran/anggaran tanpa persetujuan eksplisit.
3. Setelah masalah terkonfirmasi dan runner kembali tersedia, pertama jalankan workflow di **branch dan commit yang sama**; lihat `ubuntu-latest` benar-benar dialokasikan dan langkah npm/psql/PostgREST muncul. Baru kemudian koreksi masalah kode nyata yang dihasilkan.
4. Periksa `security-and-regression` serta `database-constraints` **keduanya sukses pada head SHA identik**. Tetap gunakan Postgres sementara dari workflow, Docker PostgREST lokal dan siswa fiktif. Jangan memindahkan pengujian ke Supabase sekolah.
5. Jangan merge PR, mengaktifkan M-058/M-059, menaikkan paket Vercel atau menerbitkan laporan saat uji belum tervalidasi.

## Risiko desain yang masih terbuka

M-058 memakai `LOCK TABLE ... SHARE` terhadap sumber global: itu hanya eksperimen untuk menguji phantom inserts, **tidak layak Production**. M-059 memperkenalkan gate per siswa tapi belum digunakan semua penulis termasuk jurnal bersama, perubahan guru/mapel dan staf, sehingga jalur lama dapat melewati gate. Snapshot hash pada RPC kandidat M-058 masih diterima dari pemanggil `service_role`; hash, scope siswa/role staf, audit, lock order dan timeout harus divalidasi dalam satu transaksi sebelum aktivasi.

**Keputusan alur tetap:** Laporan konselor berstatus `submitted` otomatis masuk *draf internal laporan orang tua* tanpa verifikasi Admin Akademik. Template blanko PDF/Excel awal tidak diubah, dan tidak ada penerbitan kepada orang tua.
