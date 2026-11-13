# M-121 — Bootstrap master atomik berbasis sesi staf (Preview-only, nonaktif)

**8 November 2026.** Baseline dari PowerShell pemilik: M-120 **5/5 PASS**, M-119 **8/8 PASS**, QA offline **182/182 PASS**, Vite build **PASS** (123 modul). Hasil tersebut adalah verifikasi **sebelum** M-121, bukan bukti runtime untuk patch baru.

## Celah integrasi

Pada M-115, `GET /api/admin/staff-master-bootstrap` memvalidasi sesi lewat `rpc/m112_resolve_staff_session` kemudian membaca `m082_master_epoch` lewat GET terpisah. Perubahan sesi/grant/epoch di antara dua request tidak dilindungi satu batas transaksi. Otorisasi perlu diperiksa kembali oleh setiap transaksi write (M-112/113), sehingga bootstrap lama tidak dengan sendirinya memberikan hak menulis; tetapi satu bootstrap yang atomik akan lebih konsisten dan lebih aman untuk UI.

## Patch yang disiapkan

- Perkenalkan mode server **`JG_STAFF_MASTER_BOOTSTRAP_MODE=atomic-preview`**, yang nonaktif secara default. Mode ini hanya berjalan bila `JG_STAFF_MASTER_CUTOVER=preview`, `JG_STAFF_OIDC_MODE=preview`, kedua origin cocok, `VERCEL_ENV=preview`, dan URL Supabase sama dengan Preview yang dipin.
- Dalam mode ini hanya panggil satu `POST rpc/m121_master_bootstrap_for_staff` dengan SHA-256 digest cookie yang dihitung pada server. Tidak boleh kirim bearer cookie atau mengizinkan body/query menentukan identitas.
- Jawaban harus tepat `{actorId,role,masterEpoch}`, dengan UUID sah, `role=academic_admin`, dan epoch aman integer. Return `null` berarti sesi ditolak (401); DB timeout/error, bentuk respons rusak atau mode salah berarti **503**; **tidak boleh fallback** ke M-112 + tabel epoch.
- Respons browser tetap hanya `{success:true,role:'academic_admin',expectedEpoch,csrfToken}`. Tidak ada perubahan format UI guru/mapel maupun PDF/Excel. Mode kosong/tidak ditetapkan mempertahankan perilaku M-115 sebelumnya dan tidak mengaktifkan fitur baru.
- Satu fixture SQL **hanya untuk Docker disposable**, `tests/fixtures/m121-atomic-master-bootstrap.sql`, menggambarkan pemeriksaan session, role, auth epoch, global grants teacher dan subject, lalu `FOR SHARE` atas sesi/staf/grants/epoch dalam satu transaksi. Definer harus milik `m108_master_owner` NOSUPERUSER/NOBYPASSRLS, dengan wrapper `security invoker` dan execute service-role only.

## Cakupan pengujian

`tests/m121-atomic-master-bootstrap.test.mjs` menambah **5 tes offline** untuk hasil positif satu RPC, respons sesi ditolak dan cacat, RPC down/rate degraded, konfigurasi tidak aman, kompatibilitas mode M-115 lama serta penegasan release gates. Tes Node menggunakan balasan database sintetis. Fixture SQL **belum dijalankan** dengan PostgreSQL; tidak boleh disebut SQL PASS hingga uji Docker/PostgREST sesungguhnya selesai.

## Jalankan PowerShell

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD

node --test tests/m121-atomic-master-bootstrap.test.mjs
node --test tests/m120-oidc-to-master-session-integration.test.mjs
npm run qa:offline
npm run build
```

**Verifikasi pemilik (8 November 2026): M-121 5/5 PASS, M-120 5/5 PASS, QA offline 187/187 PASS (0 gagal/0 dilewati), Vite build PASS (123 modul).** Ini adalah output Node lokal dari pemilik, bukan bukti eksekusi fixture SQL. Tahap M-122 menambahkan Docker/PostgREST sungguhan untuk transaksi atomik, revocation race, dan authorization grants sebelum aktivasi apa pun.

**Production tetap BLOCKED**. PR #3 Draft. Semua 10 writer M-095 dan 14 gerbang keamanan arsip M-090 tetap false. Jangan mengaktifkan `JG_STAFF_MASTER_BOOTSTRAP_MODE`, `JG_STAFF_OIDC_MODE` atau `JG_STAFF_MASTER_CUTOVER`, menjalankan fixture SQL di Supabase sekolah, mengubah credential sekolah, merge, deploy Production, atau menerbitkan laporan. Persetujuan sekolah dan audit rilis akhir tetap wajib.
