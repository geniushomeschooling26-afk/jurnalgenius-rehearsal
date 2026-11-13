# M-096 — Pembatasan PATCH siswa langsung dengan writer terkoordinasi (Docker-only)

**3 November 2026 · status: eksperimen CI-only, hasil pertama gagal; patch belum diuji ulang pada Docker.** Tidak ada instalasi ke Supabase sekolah, perpindahan izin staf Production, perubahan API aktif, atau perubahan desain PDF/Excel. PR #3 harus tetap Draft.

## Bukti yang telah dikonfirmasi

Pemilik telah menguji commit M-094 `814d43c4491a72659a715def1280ae2f5ef6ee2a` dengan **56/56 QA offline PASS** dan **45/45 HTTP PostgREST PASS**. Selanjutnya pemilik mengirim hasil **61/61 QA offline PASS** untuk suite M-095, termasuk lima pemeriksaan kesiapan cutover penulis. Pesan M-095 tidak menyertakan `git rev-parse HEAD` baru, sehingga hasilnya dianggap bukti suite M-095 yang dikirim, bukan sertifikasi terhadap SHA tertentu.

M-095 menyebut 10 permukaan penulis/consumer (8 P0, 2 P1) yang semuanya belum terkoordinasi pada sistem sekolah. M-080 sebelumnya secara nyata memperlihatkan `service_role` PATCH `students` **berhasil melewati kunci siswa**, dan M-082 memperlihatkan PATCH `teachers` melewati epoch. Pemberian gate tanpa pencabutan hak tulis langsung tidak menyelesaikan masalah itu.

## M-096: satu jalur sebagai kontrol sempit

M-096 menggunakan tabel siswa dan staf sintetis di PostgreSQL Docker yang dibuat ulang setiap kali runner berjalan. Fixture `tests/fixtures/m096-student-writer-privilege-cutover.sql` dipasang **paling akhir sesudah M-094**, karena tes-tes sebelumnya sengaja membutuhkan kemampuan PATCH langsung dan perilaku RPC lama.

Pada Docker saja, fixture melakukan:

- `REVOKE UPDATE ON TABLE public.students FROM service_role`. Ini menolak `PATCH` langsung, tetapi tidak mengubah hak `SELECT` service_role. Hak perubahan tabel lainnya **belum diputus**.
- Membuat sesi staf admin G fiktif dari M-047, setelah M-094 mencabut sesi sebelumnya. Digest berisi karakter heksadesimal `9` yang diulang 64 kali. Versi pertama memakai `g`, yang **tidak valid** menurut kontrak M-047 (`^[a-f0-9]{64}$`): fungsi penerbitan sesi mengembalikan `false` tanpa menghentikan fixture. Patch baru memeriksa hasil penerbitan dengan blok SQL `DO` dan menggagalkan instalasi jika bukan `true`.
- Menyediakan `m096_guarded_student_rename`, RPC **SECURITY DEFINER pemilik postgres superuser Docker**, hanya diberi `EXECUTE` kepada `service_role`. Ia memeriksa status sesi, pencabutan, masa berlaku, `auth_epoch`, status/peran staf, dan izin `manage` untuk UUID siswa yang tepat, serta mengambil kunci `FOR SHARE` pada baris sesi, staf, dan izin. Payload HTTP yang membawa digest sesi ini **tidak layak** digunakan sebagai autentikasi di Production.
- Membaca kunci shared master epoch M-082 lebih dulu lalu mengambil per-student gate M-059, sehingga perubahan identitas siswa yang kooperatif menunggu pemegang kunci lain. Tidak memakai `LOCK TABLE` manual baru.
- Mengubah nama siswa fiktif, menaikkan revisi gate, dan menambah audit aktor sintetis `m096_student_write_audits` dengan `request_id` unik **dalam transaksi RPC yang sama**. Gagal memasukkan audit harus me-rollback nama siswa dan revisi gate sekaligus. Audit ini append-only dari sisi peran service_role yang hanya mendapat hak SELECT; database owner masih berhak mengelolanya. Audit sintetis ini **bukan** pengganti audit sekolah.

Percobaan M-096 hanya menutup satu permukaan: **UPDATE langsung pada `public.students` untuk role service_role pada Docker**. Tidak menjamin setiap fungsi lama, penulis jurnal, konselor, guru, atau mapel sudah aman. Tidak memperbaiki global SHARE TABLE locks M-058, canonicalisasi hash Node/PostgreSQL, atau otorisasi sekolah aktif. Semua status M-095 dan 14 gate rilis M-090 tetap `false`.

## Pengujian baru

`tests/m096-student-writer-privileges-postgrest.test.mjs` menambah empat tes HTTP:

1. Service JWT `PATCH` langsung ke siswa A atau B harus ditolak setelah `REVOKE UPDATE`; `GET` tetap berhasil; sesi G harus terikat ke Admin A fiktif.
2. RPC writer baru memegang scope staf yang benar, menunggu holder gate M-080 empat detik, lalu melakukan satu pembaruan nama siswa, kenaikan revisi gate, dan audit nama lama/baru dengan aktor yang sama.
3. Permintaan untuk siswa B di luar scope, sesi A yang sudah dicabut, auditor B dengan izin baca saja, input nama yang melanggar kontrak, dan pengguna anonim semuanya harus ditolak tanpa mengubah nama atau revisi gate.
4. Memakai ulang `request_id` audit untuk mengganti nama siswa menghasilkan **PostgreSQL SQLSTATE `23505`**. Verifikasi setelah gagal harus menunjukkan nama dan revisi gate tetap sama, serta hanya satu audit semula.

`tests/m096-student-writer-contract.test.mjs` menambah tiga tes offline untuk memeriksa lokasi GRANT/REVOKE Docker saja, **kecocokan digest sesi dengan kontrak M-047**, identitas+urutan penguncian, bukti kontrol negatif bypass M-080, rollback, dan ketidakaktifan Production. Pemeriksaan urutan SQL sekarang memakai regex multiline yang mencakup epoch → gate → UPDATE → audit, menggantikan indeks substring newline yang rapuh.

Runner `scripts/m077-local-postgrest-smoke.ps1` memasang fixture dan menjalankan M-096 setelah seluruh 45 tes HTTP sebelumnya. Karena M-096 tidak mengarsipkan, jumlah arsip sintetis tetap **13**.

## Jalankan setelah checkout bersih

Dari PowerShell Windows, branch `feat/counselor-report-foundation`:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

Pada commit `0e4b430325900d7da1227debfd59712df51ca456`, pemilik melaporkan **63/64 QA offline PASS** (1 gagal pada pemeriksaan urutan SQL) dan **45/45 HTTP lama PASS**, tetapi **M-096 0/4 HTTP PASS**. Log fixture menampilkan `m047_issue_staff_session = f`, tes pertama mencapai pemeriksaan sesi dan memperoleh `null`, tes kedua selesai sebelum gate dilepas, sedangkan tes ketiga dan keempat gagal karena bergantung pada hasil tes kedua. PATCH langsung sudah ditolak dalam tes pertama sebelum pemeriksaan sesi gagal. Setelah dua patch ini, target uji ulang tetap **64/64 QA offline** (61 sebelumnya + 3 M-096) dan **49/49 HTTP** (45 sebelumnya + 4 M-096). **Target tersebut belum PASS pada patch baru.** Pesan akhir yang diharapkan:

    M-096 PASS: direct student PATCH denied; scoped gated rename audited; duplicate audit rolls back source and gate.

## Batas release

**Tidak aman untuk Production**. Memindahkan logika ini ke sistem nyata memerlukan pemilik fungsi dengan izin minimum, bukti RLS dan hak akses seluruh RPC, identitas staf yang diturunkan dari sesi cookie terverifikasi alih-alih body, seluruh penulis yang terkoordinasi, rollback dan recovery, hash kanonik, pengujian beban, rencana migrasi terukur, serta persetujuan eksplisit pemilik sekolah. Jangan menyalin fixture superuser atau menjalankan `REVOKE` ini pada database sekolah.

Kebijakan konselor `submitted` tetap langsung tampil dalam **DRAF INTERNAL** laporan orang tua tanpa keharusan verifikasi Admin Akademik dan tanpa penerbitan final otomatis.
