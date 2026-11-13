# M-035 — Snapshot draf idempoten dan penanganan hasil simpan yang hilang

**Tanggal:** 24 Oktober 2026. **Lingkup:** branch Preview `feat/counselor-report-foundation` saja. **Desain PDF/Excel tetap blanko awal.** Tidak ada perubahan migrasi atau skema database.

## Tujuan

Menghindari dua arsip identik ketika:
- admin menekan tombol Simpan beberapa kali;
- dua request POST berjalan secara bersamaan di server berbeda;
- respons HTTP simpan hilang padahal insert sudah commit;
- permintaan simpan ulang dikirim karena browser menunjukkan pesan gagal.

Arsip berbeda untuk siswa dan bulan yang sama **tetap disimpan sebagai versi baru** jika isi sumber berubah.

## Pengaman yang sudah ada

Tabel `public.student_report_draft_archives` sudah menyimpan constraint unik `(student_id,report_month,snapshot_hash)`, `status='draft'`, hak akses SELECT/INSERT untuk service_role, serta tidak memberi izin UPDATE/DELETE kepada service_role.

Server mengirim POST PostgREST dengan `on_conflict=student_id,report_month,snapshot_hash`, `Prefer: resolution=ignore-duplicates,return=representation`. **Tidak mengganti dengan merge/upsert UPDATE**. Ini menjaga snapshot historis tidak berubah.

## Perubahan M-035

1. `createReportDraftArchive` mengembalikan `reused:false` saat DB membuat baris baru, `reused:true` saat snapshot identik yang sudah ada digunakan kembali.
2. Ketika PostgREST mengembalikan `[]` karena konflik unik, server membaca baris yang memiliki siswa, bulan, dan hash tersebut, lalu memvalidasi **isi JSON snapshot** terhadap SHA-256, status DRAF, dan kepemilikan siswa/bulan. Tidak sekadar mengasumsikan sukses dari metadata.
3. Jika POST sudah commit tetapi respons HTTP hilang, server melakukan **satu pembacaan rekonsiliasi**. Sukses hanya bila arsip yang sama benar-benar tersimpan dan lolos validasi penuh. HTTP 5xx diperlakukan sebagai kegagalan ambigu dan juga direkonsiliasi dengan aturan sama. HTTP 4xx seperti 403 **tidak ditutupi** oleh rekonsiliasi.
4. Jika respons insert tidak valid, lebih dari satu baris, atau snapshot ditemukan dengan isi/hash berbeda, operasi ditolak dan tidak melaporkan keberhasilan palsu.
5. POST API admin menghasilkan **201** untuk snapshot baru dan **200** untuk arsip identik yang digunakan kembali. Panel admin menunjukkan pesan *Snapshot identik sudah ada* agar pengguna tidak mengira ada arsip baru.
6. Format draf PDF/Excel, histori snapshot, hak akses akademik, tanda tangan, dan semua kebijakan laporan tidak diubah.

## Pengujian

- `tests/report-draft-idempotency.test.mjs`: simulasi dua permintaan sama, delapan request paralel, perubahan materi membuat versi baru, lost ACK, HTTP 503 setelah commit, HTTP 403 tidak disembunyikan, pemeriksaan hash JSON disusupi, serta status API/UI.
- `tests/postgrest-draft-idempotency.test.mjs`: **PostgREST asli** ke PostgreSQL sementara GitHub Actions, hanya `127.0.0.1`, dengan siswa fiktif; delapan `POST` bersamaan harus menyimpan satu baris, retry menghasilkan `[]`, perubahan materi menghasilkan baris kedua dan versi pertama tetap utuh.
- Workflow menguji sesi admin akademik, keamanan konselor, seluruh blanko awal, unduh DRAF, dan isolasi archive M-034 selain regresi baru.

## Batas

Satu kombinasi siswa+bulan+hash sengaja hanya punya satu arsip. Dua snapshot dengan konten berbeda tetap bisa memiliki dua arsip pada bulan sama. `reused:true` **bukan** tanda laporan telah disahkan/diterbitkan.

Jika permintaan simpan terputus atau admin mengganti siswa/bulan setelah POST sampai server, server masih mungkin sudah menyimpan snapshot sebelumnya. Tidak ada proses pembatalan/rollback otomatis untuk insert yang sudah commit; buka kembali siswa dan bulan itu untuk melihat arsip yang tersimpan.

**Tidak menyentuh Supabase Production**, tidak menulis data sekolah nyata, tidak merge `main`, tidak mengaktifkan saluran unduh orang tua, dan tidak mengganti desain blanko PDF/Excel. PR #3 harus tetap DRAFT.
