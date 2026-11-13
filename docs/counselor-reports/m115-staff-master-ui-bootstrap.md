# M-115 — Bootstrap Staf & CAS UI Master Preview (tidak diaktifkan)

**8 November 2026.** Pengguna memverifikasi M-114: **140/140 QA offline PASS**. M-113 Docker HTTP tetap baseline **105/105 PASS**; M-114 tidak memerlukan perubahan SQL.

## Koneksi aplikasi yang disiapkan

- **Endpoint nyata** `GET /api/admin/staff-master-bootstrap` adalah jalur tambahan yang dibatasi pada `VERCEL_ENV=preview` + hostname Supabase Preview yang dipin dan flag server `JG_STAFF_MASTER_CUTOVER=preview`. Tidak ada fallback ke login admin bersama. Runtime default `503`, Production selalu `503`.
- GET hanya menerima permintaan dengan `Sec-Fetch-Site: same-origin`, `Host` yang cocok dengan asal HTTPS konfigurasi, tanpa query, dan cookie sesi staf `__Host-jg_staff_session` tepat satu. Setelah rate-limit fail-closed, resolver M-112 memastikan sesi `academic_admin` masih aktif. Source epoch dibaca di `m082_master_epoch`, dan token CSRF diturunkan dari cookie pada server; respons hanya `csrfToken`, `expectedEpoch`, `role`. Tidak mengekspos bearer, digest, service key, atau data siswa.
- Enam fungsi UI asli di `adminTeacherApi.js` dan `adminSubjectApi.js` kini memiliki opsi tersendiri `VITE_JG_STAFF_MASTER_UI_MODE=preview`. **Jika tidak diisi, UI lama tidak berubah**. Dalam mode ini setiap perubahan memanggil bootstrap GET, menghasilkan `requestId` UUID dari kriptografi browser, mengirim `expectedEpoch` + header `X-JG-Staff-CSRF` pada satu POST/PATCH asli. Tidak ada fallback ke penulisan lama ketika bootstrap gagal, browser kehilangan sesi, atau DB menolak CAS.
- Format respons `teacher` / `subject` tetap dipakai oleh halaman UI; desain visual sama. Penulisan status hanya mengirim `isActive`, tidak membawa data guru/mapel lain dari browser.
- GET list guru/mapel masih memakai sesi admin bersama sehingga **alur login staf baru belum end-to-end** dan GET belum siap untuk cutover. Langkah M-116 harus merancang penggantian login individual dan GET list ke sesi staf yang dapat dicabut, baru setelahnya rancangan migrasi staging DB selesai ditinjau.

## Pembatas rilis

**JANGAN mengisi** `JG_STAFF_MASTER_CUTOVER` **atau** `VITE_JG_STAFF_MASTER_UI_MODE` di deployment mana pun. Referensi resolver M-112, writer M-113, dan epoch M-082 masih fixture Docker test-only; jangan menyalinnya langsung menjadi migrasi nyata. Identitas staf sekolah, role/grant nyata, RLS, canonical historical codes, audit, migrasi, dan rencana rollback belum tersedia.

Tidak ada Supabase migrasi, deployment, perubahan PDF/Excel, atau verifikasi konselor tambahan. `submitted` konselor tetap otomatis masuk draf laporan orang tua.

**Target QA offline M-115: 148/148** (140+8). Semua 10 writer M-095 dan 14 archive M-090 tetap false, PR #3 Draft. **Production tetap BLOCKED.**
