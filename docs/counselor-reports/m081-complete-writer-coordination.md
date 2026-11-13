# M-081 — Kontrak koordinasi seluruh penulis sumber rapor (desain saja)

**31 Oktober 2026** · Jurnal Genius · PR #3 wajib tetap **Draft**. Implementasi M-081 tidak memasang migration, mengubah endpoint aktif, ataupun menggunakan database sekolah. Status pengaman: `design_only_fail_closed`.

## Bukti dan alasan keputusan

Pemilik repo membuktikan M-077 HTTP 4/4, M-079 HTTP 3/3 dan M-080 HTTP 2/2 PASS pada commit `85cd568f61749cb50a24fff7146f90b87d87af76`, menggunakan PostgreSQL/PostgREST lokal dan data siswa fiktif. **M-080 menunjukkan PATCH langsung memakai service_role dapat melewati gate siswa A**, meskipun kooperatif A menunggu dan siswa B dapat berjalan. Karena itu penguncian kooperatif parsial tidak dapat menjamin snapshot atomik di Production.

Inventaris M-061 menunjukkan **10 permukaan** yang memengaruhi sumber laporan. Kontrak mesin-terbaca M-081 di `tests/fixtures/m081-writer-coordination-contract.json` memasangkan setiap permukaan dengan cakupan transaksi, pengaman wajib, dan alasan penolakan aktivasi. Tes `tests/m081-writer-coordination.test.mjs` dibandingkan langsung terhadap inventaris M-061. `tests/helpers/m081-journal-impact.mjs` adalah **perencana kasus fiktif test-only**, bukan fungsi pengunci database atau API baru.

## Kontrak rancangan (belum diimplementasikan)

| Sumber | Koordinasi yang dibutuhkan | Risiko khusus |
|---|---|---|
| Identitas siswa | Gate per siswa; reservasi sebelum siswa baru ada | Baris gate M-059 sekarang memakai FK ke siswa; calon ID baru tidak bisa di-lock dengan metode yang sama sebelum INSERT |
| Profil dan enam sikap | Gate siswa sebelum memeriksa baris yang mungkin belum ada, CAS versi | `SELECT FOR UPDATE` pada baris yang belum ada tidak mencegah INSERT |
| Jurnal baru | Serialisasi identitas jurnal dan semua siswa anggota, UUID terurut | Penambahan `journal_students` dapat menjadi phantom |
| Revisi jurnal | Serialisasi identitas jurnal; gabungan **siswa lama dan baru**, termasuk yang dihapus; periode lama dan baru | `DELETE`/re-`INSERT` anggota, perubahan tanggal, guru, mapel |
| Konselor | Gate siswa/bulan, status dan versi; audit satu transaksi | `submitted` otomatis ikut **draf internal** orang tua; tidak membutuhkan `verified` |
| Review konselor lama | Pensiunkan endpoint dengan rencana kompatibilitas atau koordinasikan dan batasi transisinya | Endpoint historis masih callable meski UI verifikasi tidak dipakai |
| Nama guru / mapel | Koordinasi revisi master bersama atau strategi label immutable yang dirancang dan diuji | Satu perubahan nama dapat memengaruhi banyak siswa/bulan melalui join KBM |
| Arsip internal | Otorisasi staf, kunci bersama master, gate siswa, baca semua sumber, hash tepercaya, INSERT arsip dan audit **dalam satu transaksi** | Prototipe M-058 masih mengunci seluruh tabel; M-057 double-read tidak atomik |

### Kandidat urutan kunci (harus diuji deadlock)

Untuk rancangan yang menggunakan **revision/epoch master bersama**, gunakan transaksi database yang sama: ambil kunci baca epoch master untuk arsip dan kunci tulis epoch untuk perubahan guru/mapel; tetapkan urutan global sebelum mengambil gate siswa. Kunci epoch harus ditahan hingga INSERT arsip atau perubahan master berkomit. **Cek epoch sebelum/sesudah tanpa sinkronisasi komit yang sama tidak cukup** untuk mengatasi race.

Untuk revisi jurnal bersama: serialisasi identitas jurnal terlebih dahulu agar daftar anggota lama tidak berubah saat dikumpulkan; normalisasi UUID seluruh anggota lama dan baru, lalu ambil semua gate dengan urutan deterministik, serta validasi ulang daftar dan bulan lama/baru sebelum perubahan dan commit. Penulis lain wajib mengikuti protokol yang sama, termasuk penghapusan dan penggantian anggota.

Rancangan ini mengurangi keharusan mengunci tabel sumber seluruh sekolah, tetapi **tidak mengklaim sudah bebas bottleneck**. Epoch master bisa menunggu arsip lain; skalabilitas serta urutan kunci untuk kombinasi perubahan master/jurnal/siswa masih perlu dibuktikan. Jangan gunakan session-level advisory locks pada pooler transaction mode; jika mengevaluasi advisory lock, pilih bentuk `pg_advisory_xact_lock` yang benar-benar terikat transaksi, dan tetap butuh keikutsertaan semua writer.

### Batas transaksi dan otorisasi

Sebelum penulisan apa pun disetujui, transaksi harus memeriksa sesi staf individual, izin untuk siswa/bulan, status pencabutan, dan ruang lingkup operasi; seluruh validasi sumber, audit append-only, perhitungan SHA-256 kanonik **di server/DB tepercaya**, dan penyimpanan arsip immutable dilakukan dalam satu unit commit/rollback. Jangan memakai payload hash kiriman klien sebagai bukti autentik. Jalur REST `service_role` yang menulis langsung harus dipindah ke protokol lengkap atau dibatasi agar tidak dapat melewati gate.

Perubahan status/versi konselor harus tetap mengikuti keputusan M-053: setelah konselor menekan **Kirim Laporan** (submitted), isi langsung terlihat di pratinjau **DRAF INTERNAL** orang tua tanpa approval Admin Akademik dan **tidak otomatis terbit**.

## Pengujian M-081

QA offline diperluas dengan **6 tes baru**: cakupan 10 writer, gabungan siswa dan periode lama/baru, penolakan input invalid, fan-out master + arsip, kebijakan submitted dan legacy review, serta isolasi dari endpoint aktif. Perencana test-only tidak melakukan akses jaringan atau SQL.

Dari Windows, jika working tree bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline

Target total sesudah M-081 **29/29 Node offline PASS** (23 sebelumnya + 6 baru); belum terverifikasi sampai pemilik mengirim log dari SHA yang sama. M-077/M-079/M-080 HTTP yang sudah lulus tidak perlu diuji ulang hanya untuk meninjau dokumen ini.

## Pintu masuk M-082 (belum dikerjakan)

1. Sepakati kontrak actor/role/scope dan strategi *no-direct-bypass* untuk semua penulis sumber.
2. Uji prototipe tanpa global SHARE locks di PostgreSQL fiktif: dua siswa simultan, jurnal anggota berubah dan lintas bulan, label master berubah saat arsip diproses; cek rollback/deadlock/retry.
3. Uji audit+hash tepercaya dan pembatasan aksi berdasarkan staf; jangan buka fungsi ke browser ataupun memasukkan kunci `service_role` ke frontend.
4. Setelah semua bukti QA dan persetujuan eksplisit baru usulkan migrasi / rencana rollout, termasuk benchmark contention serta pemulihan.

**Jangan deploy Production, jangan merge PR #3, jangan mengubah data staging/Production sekolah, jangan memublikasikan laporan orang tua, dan jangan mengubah desain PDF/Excel yang telah disetujui.**

Referensi resmi: Supabase RLS dan secret key `service_role` (https://supabase.com/docs/guides/database/postgres/row-level-security), serta transaction-pooler dan batas session state (https://supabase.com/docs/guides/database/connecting-to-postgres).
