# M-014 — Staging Supabase terpisah: migrasi terpasang

Tanggal: 2026-10-23.

## Database yang digunakan

**HANYA staging:** `https://jbalmcdlclnipljkurpe.supabase.co`
Project ID: `jbalmcdlclnipljkurpe`.
Nama: `JurnalGenius-Staging`.
Region: `ap-southeast-2` (Australia).
PostgreSQL: 17.11.

**Produksi terpisah yang tetap tidak diubah:** `https://qsrkbfxhlhmwsekwcxkx.supabase.co`.

Verifikasi sebelum migrasi: staging memiliki 0 tabel public, 0 akun `auth.users`, 0 objek `storage.objects`, dan 0 migrasi.

## Migrasi yang telah diaplikasikan langsung ke STAGING

Semua 13 migrasi `apply_migration` mengembalikan `success:true`, sesuai file pada branch `feat/counselor-report-foundation`:
1. `20260810000100_core_schema.sql` → `jurnalgenius_core_schema`
2. `20260810000200_create_journal_rpc.sql` → `jurnalgenius_create_journal_rpc`
3. `20260810000300_update_journal_rpc.sql` → `jurnalgenius_update_journal_rpc`
4. `20260810000400_local_hardening.sql` → `jurnalgenius_local_hardening`
5. `20260811000100_admin_teacher_integrity.sql` → `jurnalgenius_teacher_integrity`
6. `20260811000200_admin_student_integrity.sql` → `jurnalgenius_student_integrity`
7. `20260811000300_admin_subject_integrity.sql` → `jurnalgenius_subject_integrity`
8. `20261022000100_counselor_report_foundation.sql` → `jurnalgenius_counselor_foundation`
9. `20261022000200_counselor_write_rpc.sql` → `jurnalgenius_counselor_write`
10. `20261022000300_admin_counselor_review.sql` → `jurnalgenius_counselor_review`
11. `20261022000400_academic_data_and_attitudes.sql` → `jurnalgenius_academic_data`
12. `20261022000500_student_draft_report_archives.sql` → `jurnalgenius_draft_archives`
13. `20261022000600_draft_archive_integrity.sql` → `jurnalgenius_archive_integrity`

**Catatan migrasi:** versi server yang dibuat Supabase adalah timestamp baru pada 2026-10-23 (mis. `20261023020842` ... `20261023021029`), bukan nomor migration filename di repository. Nama migrasi identik secara semantik, tetapi versi tidak sama dengan nama file asal. Gunakan perbandingan checksum/skema sebelum menerapkan migrasi ulang, dan jangan mengasumsikan versi GitHub otomatis cocok dengan riwayat Supabase.

## Setelah pemasangan

- 12 tabel public dibuat; ke-12-nya **RLS enabled**.
- Semua tabel memiliki **0 row** (tidak ada siswa nyata yang disalin).
- `anon` dan `authenticated` tidak memiliki `SELECT` langsung pada 12 tabel; `service_role` punya `SELECT`.
- RPC penting: `counselor_write_report`, `admin_review_counselor_report`, `admin_save_student_academic_profile`, `admin_save_monthly_attitudes`, `create_journal_from_payload`, `update_journal_from_payload`, `consume_api_rate_limit` tersedia, hanya service_role punya EXECUTE.
- Security advisor melaporkan `rls_enabled_no_policy` INFO pada 12 tabel. Dalam arsitektur server-role-only ini, RLS tidak menggunakan kebijakan untuk browser dan seluruh grant browser dicabut; status INFO ini **bukan bukti kebocoran**.
- Security advisor masih melaporkan **WARN**: `record_journal_audit()` dan `rls_auto_enable()` adalah fungsi SECURITY DEFINER yang masih dapat dieksekusi oleh `anon`/`authenticated`. Perlu hardening berikutnya; jangan abaikan sebelum rilis. Lihat https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable.

## Belum selesai

- Percobaan menjalankan fixture SQL write+rollback pada staging diblokir pemeriksaan keamanan tool. **Tidak** diklaim lulus.
- Belum di-seed data **fiktif** melalui alur resmi.
- Belum dikonfigurasi Vercel Preview dengan Supabase staging. Jangan menaruh project secret, service_role, ataupun password dalam source code/PR.
- Belum uji full browser counselor → admin → report, PDF/Excel; halaman yang sudah disetujui tidak diubah.
- Tidak ada mutasi pada produksi lama. PR #3 tetap draft dan belum di-merge.

## Langkah berikutnya

1. Audit hardening dan tutup direct EXECUTE trigger-only functions pada staging melalui perubahan migrasi yang sudah ditinjau.
2. Siapkan dataset fiktif, dan verifikasi SQL/PostgREST lewat staging terisolasi dengan data yang aman.
3. Konfigurasi deployment **Vercel Preview only** ke staging dengan secrets berbeda.
4. Tes akses counselor/admin dan regresi Jurnal Harian/IFP, baru evaluasi rilis.
