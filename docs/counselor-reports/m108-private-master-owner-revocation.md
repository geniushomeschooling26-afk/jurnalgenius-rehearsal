# M-108 — Owner Minim Hak dan Revokasi Paralel Master (Docker-only)

**7 November 2026.** Bukti pengguna pada commit `bc97d858d3fd93a4eeae5452f3e172cfde1c1ff3`: M-107 **109/109 QA offline PASS**, **83/83 HTTP Docker PASS**, tanpa fail/skip, Docker dibersihkan. Hasil ini hanya berlaku untuk lingkungan Docker sementara dan data sintetis.

## Lingkup uji M-108

- Berkas `tests/fixtures/m108-private-owned-master-writer.sql` dimuat **setelah** seluruh HTTP M-107. SQL Docker saja, bukan migrasi Supabase sekolah.
- Fungsi transaksi yang sudah lulus M-107 dipindahkan ke `m108_master_private` dan dialihkan ke owner `m108_master_owner` dengan `NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`; tidak ada lagi fungsi penulis `public.m107_guarded_master_write` yang owned by postgres. Jembatan `public.m108_guarded_master_write` berjenis **SECURITY INVOKER**, mengembalikan hasil fungsi privat.
- Owner diberi izin minimal terhadap guru/mapel, master epoch, sesi+identitas staf+master global grant, jurnal/anggota/konselor untuk fanout, dan INSERT audit. Tidak ada SELECT siswa, DELETE master, atau tulis arsip. RLS punya policy hanya untuk role nonlogin tersebut. Izin `UPDATE` kolom yang diperlukan `FOR SHARE` pada tabel sesi/identitas/grant dibuat **lock-only** dengan RLS `WITH CHECK (false)` untuk mencegah mutasi lewat owner.
- Pemeriksaan HTTP mencakup properti owner nyata PostgreSQL, deny jalur REST/RPC lama, keberhasilan penulis terotorisasi, audit idempotency collision rollback, lalu **dua race sungguhan**: pencabutan global grant subject dan pencabutan sesi staf. Revoker harus menunggu transaksi master yang sudah mengunci baris; permintaan berikutnya wajib ditolak.
- Revoker dan observability RPC adalah alat **test-only** dengan identitas tetap sintetis, bukan metode provisioning staf sungguhan; endpoint aplikasi aktif tidak memanggil satu pun fungsi M-108.

## Batasan

Ini pengujian privilege/RLS dalam **Docker sementara**, bukan desain least-privilege final Production. Policy `USING (true)` dibatasi ke satu role nonlogin uji dan hanya aman dalam lingkungan sintetis ini; **jangan salin mentah** ke Supabase sekolah. Function owner diadaptasi dari fungsi uji lama; periksa seluruh ketergantungan dan izin eksekusi, race role-downgrade, deny legacy counselor, serta koneksi cookie staf riil sebelum kandidat integrasi staging. Audit real-actor dan schema prod masih memerlukan peninjauan. Hak service_role langsung pada master tetap dicabut hanya di Docker.

Target setelah pemilik menjalankan: **113/113 offline**, **88/88 HTTP Docker** (baseline 83 + 5 M-108). Angka target ini bukan klaim PASS. Runner Docker harus membersihkan kontainer jika terjadi kegagalan.

**Production tetap BLOCKED.** PR #3 tetap Draft, seluruh 10 M-095 writer gate dan 14 M-090 release gate tetap false. Tidak ada migrasi, perubahan login/rute sekolah, publikasi laporan orang tua atau redesign PDF/Excel. Konselor `submitted` tetap DRAF INTERNAL tanpa verifikasi akademik baru.
