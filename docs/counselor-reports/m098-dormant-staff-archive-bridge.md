# M-098 — Jembatan aplikasi untuk otorisasi staf → transaksi arsip (DORMANT)

**3 November 2026 · implementasi komposisi server-side yang tidak terpasang pada endpoint aktif. Status: belum diuji ulang oleh pemilik.** Semua gate Production M-090 dan M-095 harus tetap `false`. PR #3 tetap Draft, tidak boleh merge atau deploy.

## Alasan M-098

Pemilik sudah melaporkan **67/67 QA offline PASS dan 52/52 HTTP Docker/PostgREST PASS** untuk M-097 pada SHA `b18a234a3e70f5208f35f98f887c5d65f65efb88`. Total 119 tes PASS adalah **bukti terhadap data sintetis**, bukan bukti bahwa endpoint sekolah sudah memiliki staf individual dan hak objek yang benar.

M-047 memiliki helper sesi staf dari cookie `__Host-jg_staff_session`. M-048 memiliki guard URL/metode, Origin, CSRF, tipe JSON, role, dan rate-limit yang gagal tertutup. Namun keduanya belum terintegrasi dengan endpoint arsip aktif `server/api/admin/report-draft-archives.js`, yang masih memakai `requireAcademicSession`. RPC Docker M-092 mengikat staf, scope siswa, arsip dan audit dalam satu transaksi, tetapi menerima snapshot sebagai parameter dan bergantung pada M-058 global SHARE locks serta fungsi `SECURITY DEFINER` postgres superuser. **RPC tersebut bukan backend Production yang disetujui.**

## Implementasi M-098

`server/api/_lib/staffArchiveTransactionBridge.js` menambahkan `executeDormantStaffArchivePost(req,res,opts)`, sebuah **jembatan yang disabled secara default**. Tidak ada route aktif yang mengimpor fungsi ini. Tidak ada env switch, Supabase import, RPC, migrasi, atau DML baru.

Ketika **diaktifkan hanya dalam unit test** dengan `enabled:true` dan dependensi mock yang eksplisit, jembatan:

1. Memakai `authorizeIndividualAcademicRequest` yang sudah ada untuk validasi URL khusus `POST /api/admin/report-draft-archives`, cookie staf, role `academic_admin`, Origin exact, CSRF, JSON, dan pembatasan permintaan. Jika dependency/auth gagal, **fail closed** tanpa menulis.
2. Meminta body **tepat** `{studentId, month, requestId}`. Tidak menerima `staffId`, `role`, `sessionDigest`, `snapshot`, `warnings`, `hash`, atau `actorId` yang disuplai browser. Ini sengaja lebih ketat daripada endpoint lama yang menerima `{studentId,month}`. Perubahan kontrak ke UI perlu perencanaan sendiri, bukan cutover diam-diam.
3. Menghitung `sessionDigest` dari **cookie server** menggunakan helper M-047, bukan menggunakan JSON/header identitas buatan pemanggil.
4. Memanggil **tepat satu** `transactionalArchive({sessionDigest,studentId,reportMonth,requestId})` yang disuntikkan dari test harness; **tidak ada preflight object permission terpisah** yang dapat kedaluwarsa sebelum mutasi. Jembatan ini belum menyediakan implementasi transport/database tersebut.
5. Menolak sukses palsu atau tidak konsisten: hasil harus berupa `success:true`, status `created/reused`, ID arsip dan audit UUID, actor ID cocok dengan principal yang dipastikan dari cookie, target siswa/bulan sesuai, hash SHA-256, `reportType:'internal_preview'`, `finalized:false`, `issuable:false`. Hanya metadata draf yang sudah difilter dikirim ke browser; tidak ada snapshot mentah, hash dari user atau audit actor di respons.
6. Hanya menerjemahkan kode kegagalan DB yang diizinkan ke HTTP; exception dan respons DB di luar kontrak ditutup sebagai 503. **Validasi hasil setelah commit tidak membuktikan atomicity.** Hal ini wajib dibuktikan oleh backend database yang benar.

**Kontrak backend yang BELUM diimplementasikan:** sebuah transaksi dengan pemilik fungsi berhak minimum harus membaca sesi staf terkini, menahan lock pada status/epoch/peran dan grant **siswa yang tepat**, mengoordinasikan seluruh penulis sumber, menyusun snapshot dan metadata dari sumber terpercaya, menyamakan byte hash kanonik dengan Node, melakukan insert/reuse arsip immutable dan audit aktor asli **atomik**. `auditId` pada balasan harus berasal dari baris audit yang baru disimpan. Tidak boleh menyambungkan langsung ke RPC M-092 (snapshot disuplai caller), M-089 (superuser/global lock), atau fungsi test M-096 (writer siswa).

## Pengujian M-098

`tests/m098-staff-archive-bridge.test.mjs` menambahkan **9 pengujian Node** dengan fungsi penyimpanan **mock**, yang mencakup:

- Disabled default: tidak ada pemeriksaan sesi atau panggilan database.
- Cookie sah, CSRF, Origin, role dan limiter memanggil transaksi tepat satu kali dengan digest dari cookie.
- Field identitas/staf/snapshot yang diselundupkan melalui body ditolak tanpa transaksi.
- Cookie hilang atau ganda, sesi hilang, dan auditor read-only ditolak.
- Origin silang, CSRF salah, URL tersamarkan dan GET ditolak.
- Store staf, limiter, backend transaksi tidak tersedia → gagal tertutup tanpa membocorkan pesan internal.
- Sesi dicabut/izin scope gagal di DB, perubahan sumber, actor/audit yang tak cocok, metadata berstatus final → gagal tertutup.
- `reused` dikembalikan sebagai DRAF, tanpa pemanggilan DB kedua.
- Guard statis tidak ada route aktif yang mengimpor jembatan, tidak mengimpor Supabase langsung, dan M-090/M-095 tetap false.

Bukti ini **bukan** tes browser ke database sungguhan dan **tidak** bisa menaikkan gate integrasi/Production. Unit test mock tidak dapat menguji race revoke setelah preflight; diperlukan uji nyata setelah backend baru ada.

## Verifikasi lokal pada Windows

Pastikan branch `feat/counselor-report-foundation` bersih, lalu:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline

**Target baru: 76/76 offline** (67 M-097 sebelumnya + 9 M-098). **Belum dinyatakan PASS**. Tidak perlu mengulang HTTP Docker karena M-098 tidak mengubah fixture SQL ataupun runner; bukti HTTP terakhir tetap **52/52** pada M-097.

## Ketentuan yang tidak berubah

- No merge PR #3, no deploy, no Supabase database sekolah/staging write, no raw privileged function installation.
- Semua **10** jalur M-095 tetap diblokir untuk integrasi pada endpoint aktif, dan **14** gate M-090 tetap `false`.
- Desain PDF/Excel yang disetujui tidak diubah. Konselor berstatus `submitted` tetap otomatis ikut **DRAF INTERNAL** laporan orang tua tanpa persetujuan Admin Akademik wajib.
