# M-106 — Pemeriksaan Awal Master Guru dan Mata Pelajaran (Source-only)

**7 November 2026.** Pengujian pengguna pada `45ae8df1b11263ab0b23ce57b3c7f2ca8ae70cd7` telah **101/101 offline PASS** dan **77/77 HTTP Docker PASS** hingga M-105. Semua SQL dan REST HTTP yang diuji berada dalam lingkungan Docker internal sementara. Tidak ada bukti keamanan Production dari angka tersebut.

## Temuan inventaris master aktif

Sumber dan route yang ada, bukan dibuat-buat:

- **Guru:** `server/api/_lib/adminTeachers.js` mengirim `POST teachers` untuk tambah, `PATCH teachers?id=...` untuk perubahan nama/kode dan perubahan `is_active`. Route aktif: `/api/admin/teachers`, `/api/admin/teachers/[id]`, dan `/api/admin/teachers/[id]/status`. Permintaan melewati admin session, origin check dan rate limit, tetapi mutasi REST langsung **tidak memanggil master epoch M-082 atau catatan aktor di transaksi yang sama**.
- **Mata pelajaran:** `server/api/_lib/adminSubjects.js` setara: `POST subjects`, `PATCH subjects?id=...` untuk nama/kode dan `is_active`, melalui tiga route `/api/admin/subjects...`. Tidak ada koordinasi epoch pada mutasi aktif.
- `supabase/migrations/20260810000100_core_schema.sql` memberi `service_role` `SELECT/INSERT/UPDATE/DELETE` terhadap kedua tabel master. RLS pada tabel tidak menggantikan pencabutan izin efektif role server.
- `server/api/_lib/studentMonthlyPreview.js` membuat join `journals!inner(...,teachers(name),subjects(name))`. Artinya nama guru/mapel **merupakan dependensi lintas siswa**, bukan hanya perubahan label pada satu profil.
- M-082 telah membuktikan pada Docker bahwa direct teacher `PATCH` dapat melewati epoch. M-104 membaca epoch dengan `FOR SHARE`; namun hal ini saja tidak cukup apabila master writer aktif tidak menambah epoch dalam transaksi yang sama.

## Kriteria desain sebelum cutover

1. Cabut seluruh hak tulis efektif `service_role` langsung pada `teachers` dan `subjects` **hanya di Docker disposable**, setelah semua suite kontrol negatif M-082 dan M-105 selesai.
2. Sediakan writer yang memeriksa sesi staf yang revocable, peran, dan kebijakan cakupan semua siswa terdampak **dalam transaksi yang sama**, bukan menyamakan cookie admin aplikasi saat ini dengan identitas staf individual.
3. Master writer harus mengambil `UPDATE` master epoch **sebelum** memutasi nama/kode/status. Semua pembaca snapshot dan jurnal yang bekerja sama harus mengambil `FOR SHARE` epoch sebelum membaca sumber sehingga tidak melihat gabungan snapshot yang kontradiktif.
4. Terangkan dan uji efek perubahan ke semua siswa/bulan yang merujuk master yang sama, termasuk siswa yang tidak sedang diminta. Hindari satu student gate saja untuk master global.
5. Tangani `POST` yang membuat ID/kode master baru: kunci identitas sebelum baris ada, bukan hanya `SELECT FOR UPDATE` pada baris belum ada. Pastikan uniqueness, race, dan rollback tertutup.
6. Audit aktor dan permintaan harus immutable, idempoten, serta satu transaksi dengan perubahan master+epoch. Uji duplicate audit ID, rollback, revokasi/role change paralel, timeout/deadlock, dan pemulihan.
7. Pertahankan `journal_create`, `journal_replace`, counselor, archive dan seluruh jalur penulis aktif lain sebagai **blokir rilis** sampai setiap penulis mengikuti protokol koordinasi yang sama.

## Lingkup M-106 saat ini — source-only

`tests/fixtures/m106-shared-master-preflight.json` dan `tests/m106-shared-master-preflight.test.mjs` hanya memetakan dua jalur master ke manifest M-061, kontrak M-081, M-095, M-082, M-104, route aktif dan ketergantungan preview. Ada **4 tes offline** baru yang mengunci kelengkapan inventaris, risiko bypass, fanout, dan status rilis. **Belum ada migrasi SQL, REST cutover atau HTTP M-106**. Baseline M-105 tetap **101/101 offline dan 77/77 Docker HTTP PASS**; target M-106 adalah **105/105 QA offline**, belum terverifikasi runtime.

**Production tetap BLOCKED.** PR #3 tetap Draft. Ke-10 writer approval M-095 dan 14 release gate M-090 tetap false. Data sekolah dan endpoint aktif tidak diubah. Tidak boleh melakukan deployment migrasi, mengubah sistem login, mengaktifkan laporan orang tua, atau mengganti desain PDF/Excel. Konselor `submitted` tetap masuk DRAF INTERNAL orang tua tanpa verifikasi admin baru.
