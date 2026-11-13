# M-050 — Penyimpanan idempoten, konflik revisi, dan pencabutan izin saat transaksi

**Tanggal:** 27 Oktober 2026. **Cakupan:** prototipe sintetik pada branch `feat/counselor-report-foundation`, **PR #3 DRAFT**. Tidak ada migrasi Supabase staging atau Production.

## Sasaran

M-049 membuktikan bahwa catatan akademik **fiktif** dan audit append-only M-042 bisa diubah/ditambahkan dalam **satu transaksi** PostgreSQL. M-050 memperketat uji untuk permintaan ganda dan permintaan yang berjalan ketika sesi staf atau izin siswa dicabut. Hasil pengujian tidak berarti endpoint aktif sudah memakai RPC ini.

## Perubahan

1. `tests/fixtures/m050-concurrent-audit-idempotency.sql` adalah **fixture SQL pada database PostgreSQL runner CI yang kemudian dibuang**, **bukan migrasi produksi**. Menambahkan tabel `m050_synthetic_save_requests` dengan `request_id` unik, identitas staf/siswa, isi payload sintetis, `expected_revision` dan nomor revisi yang sudah disimpan. Tabel memiliki RLS aktif, hak `anon`/`authenticated` dicabut, `service_role` hanya diizinkan SELECT, INSERT dan UPDATE kolom hasil.
2. RPC **`m050_save_synthetic_note_once`** (`SECURITY INVOKER`, hanya `service_role`) mengunci baris sesi, identitas dan izin siswa dengan `FOR SHARE`; memeriksa session revocation, epoch izin staf, peran Admin Akademik dan grant `manage` **dalam transaksi yang sama dengan penulisan**. Melakukan klaim unik ID permintaan memakai `INSERT ... ON CONFLICT DO NOTHING` sehingga pengulangan paralel menunggu transaksi pemenang dan mengembalikan hasil `reused` tanpa perubahan kedua.
3. Jika ID permintaan diulang dengan staf, siswa, nomor revisi atau teks berbeda, RPC **menolak**, tidak menjadikannya perubahan baru. Jika nomor revisi terbaru tidak sama dengan `expected_revision`, RPC **menolak perubahan kedaluwarsa**, bukan menimpa edit sebelumnya. Penguncian baris catatan `FOR UPDATE` memastikan hanya satu dari beberapa request dengan revisi lama bisa berhasil.
4. RPC menulis revisi catatan **sintetis** dan satu event audit M-042 **secara atomik**. Bila audit ditolak atau gagal, klaim idempotensi maupun mutasi catatan ikut rollback. Tidak pernah ada keberhasilan setengah transaksi.
5. `server/api/_lib/staffAcademicObjectScope.js` memperoleh method `saveNoteOnce()` khusus prototipe yang memeriksa parameter dan hasil ketat, menggunakan RPC tersebut melalui adapter server. **Tidak diimpor oleh route akademik sekolah.** Tidak ada token staff, raw cookie atau data siswa asli di dalam tes.

## Bukti pengujian

| Kasus | Hasil yang diverifikasi |
|---|---|
| 12 POST paralel memakai `request_id` + payload identik | 1 `created`, 11 `reused`, tepat 1 penambahan revisi dan 1 audit |
| 8 POST paralel memakai `expected_revision` sama tetapi ID permintaan berbeda | Tepat 1 berhasil; sisanya konflik; hanya 1 audit |
| Pengulangan ID yang sama untuk payload berbeda | Ditolak tanpa mutasi |
| Stale revision / permintaan siswa lain / Auditor mencoba menulis | Ditolak tanpa mutasi atau audit |
| Audit M-042 gagal karena constraint unik | Catatan dan klaim request dibatalkan atomik |
| Revoke sesi di transaksi DB yang belum commit, sementara RPC write telah dikirim | Write menunggu kunci dan ditolak setelah revoke commit |
| Grant siswa diubah ke `read` dalam transaksi DB yang belum commit saat write telah dikirim | Write menunggu dan ditolak setelah grant commit |
| Replay permintaan lama setelah logout | Ditolak; tidak mengungkap hasil sebelumnya |
| RLS serta hak RPC `anon`/`authenticated` | Ditolak |
| Binary PDF/Excel, render/regresi M-001–M-049 | Tetap diuji CI |

File uji:
- `tests/m050-concurrent-audit-smoke.sql`: replay berulang, konflik payload, CAS dan rollback audit yang gagal.
- `tests/postgrest-m050-concurrency.test.mjs`: HTTP ke PostgREST lokal + koneksi `psql` CI untuk menahan transaksi revokasi secara deterministik; menguji urutan yang benar ketika writer menunggu kunci.
- `tests/m050-postgrest-persisted-verification.sql`: memeriksa **hasil commit yang benar-benar tersimpan**—jumlah row idempoten, versi catatan, 1 audit untuk 12 replay, 1 audit untuk 8 CAS, dan 0 audit dari write yang ditolak.
- `tests/staff-m050-atomic-write.test.mjs`: kontrak adapter, fail-closed, permintaan/hasil cacat dan verifikasi tidak ada route aktif yang menggunakan prototipe.
- `.github/workflows/counselor-security.yml`: seluruh rangkaian berjalan sesudah M-049, hanya di database dan HTTP `127.0.0.1` pada runner.

## Batas implementasi dan risiko saat migrasi nyata

- Prototipe hanya memakai `m049_synthetic_student_notes`; **data rapor, profil, sikap, laporan konselor, dan arsip yang dipakai sekolah belum menggunakan penulisan ini**. Jangan menyatakan audit semua endpoint operasional sudah atomik.
- `service_role` masih memiliki hak tulis langsung pada tabel sintetis sebagai syarat fixture CI. Di produksi, **batasi hak tabel langsung**, gunakan schema privat dan fungsi server-reviewed, atau audit dapat dilewati oleh pemanggil dengan hak servis. Selain append-only trigger, perlu kebijakan operator, audit event untuk pengubahan grant serta penghapusan/retensi sesuai persetujuan.
- Fixture idempotensi menyimpan teks sintetis untuk pencocokan payload. **Jangan menyimpan teks siswa atau data pribadi dengan desain ini di produksi tanpa mitigasi privasi**. Rancang fingerprint server-side yang aman, TTL/retensi, pembersihan berkala, batas kapasitas dan kebijakan penghapusan/arsip lebih dulu.
- Unik `request_id` berlaku satu aksi laporan sintetis; implementasi produksi perlu namespaces per operasi, resolusi konflik dan API error yang jelas (`409` untuk konflik, bukan retry tanpa batas).
- Penguncian sesi/izin berlaku sampai transaksi commit. Pada permintaan yang *telah selesai* sebelum revoke commit, penulisan sah; perubahan yang datang sesudah revoke tidak sah. Ini bukan jaminan pembatalan retroaktif. Kaji deadlock, monitoring latensi, timeout, urutan lock dan uji skala produksi sebelum rollout.
- Persetujuan resmi Admin/Auditor, IdP + MFA, sesi individual yang benar-benar aktif, perlindungan objek di seluruh query, pencabutan izin, audit mutasi akademik dan QA browser tetap menjadi **gerbang sebelum akses staf riil**.

**Tidak dilakukan:** migrasi/penulisan Supabase staging/Production; perubahan akun staf asli; login individual operasional; merge main; deployment Production; publikasi rapor orang tua; perubahan desain awal blanko PDF/Excel. PR tetap **DRAFT**.
