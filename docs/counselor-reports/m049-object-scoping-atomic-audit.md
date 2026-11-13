# M-049 — Pemeriksaan akses objek siswa dan audit perubahan atomik

**Tanggal:** 27 Oktober 2026. **Status:** prototipe CI-only, belum terintegrasi ke endpoint sekolah. **Branch:** `feat/counselor-report-foundation`; PR #3 DRAFT.

## Lingkup implementasi

M-048 membatasi endpoint berdasarkan peran, metode HTTP, asal permintaan dan CSRF. M-049 melengkapi dengan pemeriksaan **objek siswa dan laporan tertentu (BOLA/IDOR)** yang sumber kebenarannya berasal dari foreign key dan daftar izin server-side, bukan `studentId` yang diklaim browser.

`server/api/_lib/staffAcademicObjectScope.js` menyediakan adapter server (nonaktif) untuk memeriksa akses menurut `student`, `draft_archive`, atau `counselor_report`. Pemetaan path/method ke objek ditetapkan eksplisit. Hash sesi individual dihitung server-side dari cookie M-047 dan tetap diperiksa status/epoch/role-nya oleh PostgreSQL. Fungsi `authorizeAcademicObjectFromRequest()` tidak dipakai route aktif.

Fixture `tests/fixtures/m049-scoped-object-atomic-audit.sql` adalah **database sementara dalam CI, bukan migrasi Supabase**. Tabel izin `m049_staff_student_scopes` menyimpan izin baca/kelola terpisah untuk staf fiktif, dengan akses SQL hanya `service_role` dan RLS aktif. RPC `m049_authorize_scoped_object` menautkan ID arsip dan laporan konselor ke siswa yang benar melalui foreign key. Identitas individual harus masih aktif, sesinya belum dicabut/kedaluwarsa, dan `auth_epoch` masih sama.

Untuk membuktikan **audit atomik**, `m049_save_synthetic_student_note` melakukan revalidasi sesi dan izin melalui penguncian baris di database, mengubah **catatan sintetis fiktif**, kemudian menyimpan event audit M-042 dalam **satu transaksi**. Jika event audit gagal (contoh: `request_id` yang sudah digunakan), perubahan catatan dan kenaikan revisi ikut **rollback**. Pengujian tidak mengubah data profil/penilaian sekolah. Ini **bukan** bukti bahwa seluruh write endpoint operasional sudah audit-atomik: migrasi setiap endpoint tersebut masih tertunda.

## Hasil uji

- `tests/m049-object-scope-audit-smoke.sql` mengecek RLS dan grant RPC, peran Admin vs Auditor, silang siswa A/B, ID arsip yang benar/salah, laporan konselor lintas siswa, sesi tidak dikenal, write terlarang, satu write sah beserta event audit, serta rollback jika audit melanggar constraint unik.
- `tests/postgrest-object-scope-audit.test.mjs` menguji akses DB/PostgREST nyata (localhost runner CI) dengan staf dan siswa fiktif: Admin tidak dapat mengakses arsip maupun siswa di luar cakupannya; Auditor hanya dapat membaca objek yang memiliki izin; pencabutan sesi segera menutup akses.
- `tests/staff-academic-object-scope.test.mjs` mengecek pemetaan objek dari request.
- Setelah tes awal menemukan data arsip fiktif tidak memenuhi integritas wajib, fixture diperbaiki agar menyertakan metadata siswa, bulan laporan, sumber KBM lengkap, dan flag internal yang konsisten. Fixture M-049 memakai bulan **Agustus 2026** agar tidak mengganggu tes idempotensi arsip M-035 untuk **Oktober 2026**.
- **GitHub Actions M-049 2/2 PASS:** https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40432899801

## Belum diaktifkan dan masih perlu diselesaikan

Sebelum penggunaan nyata, sekolah harus menyetujui cakupan akses data masing-masing Admin Akademik/Auditor, provisioning individual + MFA, migrasi tabel izin ke schema privat, aturan perubahan dan pencabutan grant, serta audit trail yang tidak bisa diubah. Khusus data siswa, akses preview/list maupun ekspor harus dipisahkan dengan otorisasi per siswa di query database—tidak cukup hanya guard per endpoint. Seluruh endpoint penulisan akademik harus memindahkan otorisasi, mutasi, audit dan commit ke **satu transaksi** di DB. Uji kebocoran data melalui export massal, pagination, filter, dan akses siswa saudara/antar kelas masih menjadi gerbang aktivasi.

**Tetap nonaktif:** tidak ada login individual operasional, migration Supabase staging/Production, perubahan akun nyata, penggabungan ke main, deploy Production, penerbitan rapor kepada orang tua, atau perubahan desain blanko PDF/Excel asli.
