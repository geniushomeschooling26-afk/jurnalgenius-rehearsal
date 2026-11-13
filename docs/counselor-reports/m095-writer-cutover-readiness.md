# M-095 — Gerbang cutover semua penulis sumber laporan

**3 November 2026 · status `review_only_writer_cutover_blocked`.** Dokumen ini **tidak mengaktifkan** perubahan pada login, izin, RPC, API, RLS, database sekolah, maupun laporan PDF/Excel. PR #3 tetap Draft dan tidak boleh di-merge.

## Bukti aktual terakhir

Pemilik menjalankan QA pada exact commit `814d43c4491a72659a715def1280ae2f5ef6ee2a`. Hasilnya adalah **56/56 Node offline PASS** dan **45/45 HTTP PostgREST PASS** (M-077–M-094). M-094 membuktikan pada Docker fiktif bahwa penurunan peran menunggu transaksi arsip, pengembalian peran tidak menghidupkan kembali sesi lama berkat `auth_epoch`, dan benturan audit memicu rollback sebelum pencabutan sesi selesai.

Keberhasilan itu **belum** berarti Production. Fixture M-058 masih memakai global SHARE locks, M-089/M-092/M-093 memakai fungsi `SECURITY DEFINER` milik superuser pada Docker, dan sesi staf sekolah aktif masih menggunakan mekanisme berbeda. Penulis sumber yang tidak ikut gate tetap berisiko membuat snapshot arsip tidak konsisten.

## Inventaris yang memerlukan cutover

`tests/fixtures/m095-source-writer-cutover-gates.json` dibangun langsung dari inventaris **M-061** dan kontrak koordinasi **M-081**. Tidak ada permukaan yang dihilangkan dan tidak ada satu pun yang ditandai aman/aktif. Delapan jalur P0 dan dua jalur P1 semuanya tetap menjadi **blocker rilis**:

| Jalur | Prioritas | Syarat koordinasi sebelum cutover |
|---|---|---|
| Identitas siswa | P0 | Reservasi identitas baru sebelum INSERT; gate siswa dan izin staf |
| Profil akademik | P0 | Kunci sebelum pemeriksaan baris yang belum ada; CAS dan audit |
| Sikap bulanan | P0 | Kunci siswa/bulan, CAS, validasi bulan dan audit |
| Jurnal baru | P0 | Serialisasi jurnal dan seluruh anggota siswa baru terurut, cegah phantom |
| Revisi jurnal | P0 | Kunci gabungan siswa lama/baru, termasuk siswa dihapus; kedua periode |
| Laporan konselor | P0 | `submitted` langsung masuk **DRAF INTERNAL**, `draft` tidak; tidak perlu persetujuan Admin Akademik |
| Review konselor historis | P0 | Endpoint lama harus dibatasi/pensiun dengan kompatibilitas; tidak memperkenalkan verifikasi wajib |
| Arsip internal | P0 | Validasi staf, cakupan siswa, sumber, metadata, hash, arsip dan audit dalam transaksi; **tanpa global SHARE locks** |
| Guru | P1 | Epoch master sebelum nama diubah; koordinasi seluruh laporan yang memakai nama tersebut |
| Mata pelajaran | P1 | Epoch master sebelum label berubah; koordinasi semua pengguna nama mapel |

P1 **bukan berarti boleh diabaikan saat rilis**. Satu perubahan nama guru atau mata pelajaran dapat memengaruhi banyak laporan siswa. M-082 membuktikan PATCH langsung `service_role` dapat melewati epoch master. M-080 juga membuktikan PATCH siswa langsung dapat melewati gate siswa. Artinya penambahan gate saja tanpa menutup hak tulis langsung tidak cukup.

## Urutan tahapan dan bukti penerimaan

1. Inventaris hak akses sebenarnya; hapus/cabut jalur tulis langsung yang tidak melalui transaksi terotorisasi dalam lingkungan yang disetujui, tanpa mengganggu operasi sekolah sebelum ada rencana rollback.
2. Integrasikan sesi staf individual yang dapat dicabut, cek izin terhadap siswa, dan audit immutable dalam transaksi yang sama. Kontrol cookie/CSRF harus berasal dari server tepercaya.
3. Koordinasikan penulis identitas siswa, profil, dan sikap. Reservasi siswa baru harus diperhitungkan karena FK-backed M-059 gate tidak dapat mengunci siswa yang belum ada.
4. Koordinasikan pembuatan/penggantian jurnal, keanggotaan lama/baru, penghapusan anggota dan perpindahan bulan dengan urutan kunci global.
5. Koordinasikan laporan konselor `submitted`, revisi serta endpoint review lama tanpa mengubah aturan visibilitas DRAF INTERNAL.
6. Koordinasikan perubahan label bersama guru/mapel melalui epoch yang sama dengan pembaca arsip, termasuk fan-out semua siswa/bulan yang merujuknya.
7. Bentuk snapshot dari sumber terverifikasi, metadata dari aturan pratinjau, digest kanonik yang sama pada Node/PostgreSQL, lalu simpan arsip+audit tanpa global SHARE TABLE locks dan tanpa bypass RPC lama.
8. Lakukan uji adversarial serentak, deadlock/retry, timeout, RLS, hak pemilik fungsi minimum, kinerja dan rollback pada lingkungan yang **secara eksplisit disetujui**. Perlu keputusan pemilik sebelum migrasi/rollout.

Setiap jalur menyimpan status `noDirectWriteBypassProven:false`, `coordinatedOnLiveEndpoints:false`, `sameTransactionAuthorizationProvenLive:false`, `actorAuditAndRollbackProvenLive:false`, dan `productionApproved:false`. Semua **14 gate Production M-090** juga tetap false.

## Tes offline M-095

`tests/m095-writer-cutover-readiness.test.mjs` menambahkan **5 tes Node source-only** untuk memeriksa:

- 10 permukaan inventaris cocok dengan M-061 dan prioritas 8 P0 / 2 P1, semua status fail-closed.
- Detail API, route, scope, dan safeguard sesuai M-081 yang sudah ada.
- Eksperimen M-080/M-082 tetap tercatat sebagai **bypass** penulisan langsung, bukan sebagai keberhasilan koordinasi.
- Keanggotaan jurnal lama/baru dan aturan konselor `submitted` tidak hilang.
- Global SHARE locks, identitas staf produksi, hash kanonik lintas runtime, audit dan status rilis tetap terblokir.

Perintah verifikasi Windows PowerShell pada working tree bersih:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline

**Target baru: 61/61 offline** (56 yang telah terbukti + 5 baru). Karena M-095 hanya menambah manifest, tes dan dokumen, **tidak perlu mengulang Docker untuk M-095**. Tidak ada hasil runtime M-095 yang boleh disebut PASS sebelum pengujian pemilik.

## Keputusan

**Jurnal Genius belum siap untuk Production pada mekanisme arsip yang sedang dieksperimenkan.** Ini bukan pernyataan bahwa format laporan atau fitur aplikasi yang sudah disetujui salah; ini tentang keamanan dan integritas proses pengarsipan. Jangan merge PR #3, memasang fixture CI-only di Supabase sekolah, mengaktifkan fungsi dengan hak postgres superuser, mengubah desain PDF/Excel, atau mewajibkan verifikasi konselor yang semula tidak dibutuhkan.
