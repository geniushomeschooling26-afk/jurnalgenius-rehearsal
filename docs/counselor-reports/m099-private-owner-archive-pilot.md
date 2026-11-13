# M-099 — Pilot transaksi arsip dengan pemilik fungsi non-superuser (Docker-only)

**3 November 2026 · status: belum diuji pada PostgreSQL Docker oleh pemilik.** PR #3 tetap Draft. M-099 adalah pilot berbasis **skema privat dan data sintetis**, bukan fungsi penyimpanan laporan siswa yang sebenarnya. Tidak ada migrasi, endpoint sekolah, login nyata, hak akses database sekolah, atau desain PDF/Excel yang diubah.

## Baseline yang terverifikasi

Pemilik mengirim `npm run qa:offline` dengan **76/76 PASS, 0 FAIL** untuk M-098. Bukti HTTP Docker terbaru tetap **52/52 PASS** dari M-097 (commit `b18a234a3e70f5208f35f98f887c5d65f65efb88`), sebab M-098 hanya menambahkan kode dormant dan unit test. Dengan demikian 128 kasus terakhir sudah berhasil, tetapi **belum membuktikan integrasi database dengan M-098**.

## Risiko yang M-099 mulai tangani

M-089/M-092 menguji transaksi dan audit, tetapi `SECURITY DEFINER` masih dimiliki `postgres` superuser dalam Docker, sedangkan M-058 memakai global source-table SHARE locks. Memindahkan prototipe tersebut langsung ke Supabase sekolah tidak layak. Kewenangan fungsi perlu diperiksa independen dari aplikasi dan role `service_role`.

PostgreSQL memerlukan izin UPDATE (setidaknya pada satu kolom) untuk `SELECT ... FOR SHARE`, sehingga peran dengan hak baca saja tidak otomatis cukup untuk penguncian; sebab itu M-099 memakai **tabel dan peran privat yang hanya memiliki akses ke data sintetis**. Desain role dengan izin minimum terhadap **tabel sekolah nyata** dan koordinasi seluruh penulis masih harus dirancang serta direview tersendiri.

## Pelaksanaan pilot

Fixture `tests/fixtures/m099-private-owned-archive-pilot.sql` dipasang **hanya setelah M-097** di jaringan Docker internal yang otomatis dibersihkan. Di dalam transaksi pemasangan:

- Buat `m099_pilot_owner` dengan `NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT` dan skema `m099_archive_pilot` yang tidak diekspos di PostgREST.
- Buat tabel privat sesi staf sintetis, scope per siswa, sumber nama siswa, arsip minimal, dan audit aktor. Kelima tabel `ENABLE ROW LEVEL SECURITY` serta `FORCE ROW LEVEL SECURITY`. Kebijakan `USING(true)` hanya untuk **data privat milik role tersebut** dan **bukan contoh kebijakan RLS untuk tabel sekolah**.
- Fungsi `m099_archive_pilot.archive_student_source` adalah satu `SECURITY DEFINER` milik role **non-superuser**, dengan `search_path` terbatas, pengecekan sesi, peran, izin `manage` untuk siswa yang tepat, kunci baris sesi dan grant, dan kunci baris sumber siswa privat.
- Fungsi menyusun **snapshot minimal dari data SQL**, bukan dari body pemanggil: `student.id`, `student.name`, `sourceRevision`, `month`, `reportType:'internal_preview'`, `finalized:false`, dan `issuable:false`. Menghitung digest `SHA-256` pada PostgreSQL, melakukan insert/reuse arsip privat dan memasukkan audit aktor dengan `request_id` unik **dalam transaksi yang sama**.
- Ekspos satu wrapper `public.m099_pilot_archive` berstatus `SECURITY INVOKER` terbatas pada `service_role`, sementara fungsi `SECURITY DEFINER` tetap pada skema non-exposed. Ada helper inspeksi/tes revoke khusus data fiktif. Pengujian membaca katalog `pg_proc` untuk memverifikasi **pemilik fungsi benar-benar `m099_pilot_owner` dan `prosecdef=true`**, bukan hanya memeriksa atribut sebuah role yang tidak digunakan. Owner tidak bisa login, bukan superuser, tidak memiliki `BYPASSRLS`, dan tidak punya hak `SELECT/UPDATE` tabel `students` nyata atau `INSERT` ke arsip laporan sekolah.
- Fungsi bukan route aplikasi. M-098 tetap **disabled**, tidak ada adapter transport dari browser atau Supabase sekolah, dan tidak ada snapshot/report nyata yang disimpan.

**Batas penting:** semua tabel sumber yang dibaca M-099 adalah **tabel privat milik fungsi**, sehingga pilot belum membuktikan penguncian dan izin yang aman untuk tabel sumber sekolah. Snapshot belum lengkap (tidak memuat jurnal, materi, konselor, mapel, guru, dan sikap), *digest* masih memakai serialisasi JSONB PostgreSQL (celah kanonik Node/PG M-085 tetap terbuka), dan tidak ada koordinasi menyeluruh terhadap 10 penulis M-095. Pilot tidak boleh dianggap transaksi Production.

## Bukti yang ditargetkan

`tests/m099-private-owned-archive-postgrest.test.mjs` menambah **3 tes HTTP**:

1. Konfirmasi peran fungsi non-superuser/non-BYPASSRLS/no-login dan tidak bisa membaca/menulis tabel sekolah; arsip minimal dibuat dari sumber DB, permintaan identik dengan request ID lain menggunakan arsip yang sama tetapi menghasilkan audit baru.
2. Staf auditor, sesi tak dikenal, dan siswa yang bukan dalam scope Admin ditolak tanpa arsip/audit; tambahan parameter `p_snapshot` buatan caller dan akses anonim ditolak.
3. Duplikasi `request_id` mengembalikan SQLSTATE `23505`; arsip yang baru hendak dibuat harus *rollback* tanpa merusak audit lama. Setelah sesi direvoke, permintaan berikutnya ditolak.

`tests/m099-private-owned-archive-contract.test.mjs` menambah **3 tes Node offline** tentang owner/privilege, sumber & audit transaksi, isolasi runner serta status keamanan yang tetap terblokir. Runner juga memastikan hitungan arsip publik sintetis tetap **13**, karena M-099 hanya memakai skema privat.

## Cara menjalankan pada branch bersih

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target belum teruji: 79/79 tes offline** (76 sebelumnya + 3 baru) dan **55/55 HTTP Docker** (52 sebelumnya + 3 baru). Pesan terakhir yang ditargetkan:

    M-099 PASS: private non-superuser owner, DB-derived minimal snapshot, actor audit and rollback.

Pemasangan role/tabel private hanya dilakukan pada PostgreSQL Docker disposable. Semua gate M-090 (**14**) dan M-095 (**10**) harus tetap `false`; jangan merge PR #3 atau menyalin SQL ini ke Supabase sekolah.

## Syarat berikutnya sebelum Production

Fungsi arsip baru yang sesungguhnya tetap memerlukan: sumber lengkap dan terpercaya, lock koordinasi semua penulis (tanpa global SHARE locks), actor sesi cookie staf dengan verifikasi DB yang dapat direvoke, *function owner* paling minimal untuk skema sebenarnya, pemeriksaan RLS, byte SHA-256 kanonik identik dengan Node, serta audit atomik dan rollback yang diuji dengan konkurensi pada lingkungan terpisah yang disetujui. M-098 akan tetap dormant sampai syarat tersebut diverifikasi.

Format PDF dan Excel yang telah disetujui tetap tidak berubah. Konselor `submitted` tetap masuk **DRAF INTERNAL** laporan orang tua secara otomatis, tanpa persetujuan wajib Admin Akademik.
