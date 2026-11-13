# M-105 — Isolasi privilege identitas dan scope staf (Docker disposable only)

**7 November 2026.** Pengguna mengonfirmasi keluaran akhir **M-104 PASS** dan cleanup Docker pada commit `3091d2452caeb53d83ee5fa862ac8ee65371142d`. Rangkaian HTTP M-077–M-104 selesai, yang mencakup 74 tes HTTP kumulatif apabila seluruh runner berjalan sesuai kontraknya. Namun ringkasan QA offline 98/98 tidak disertakan pada potongan terakhir dan tidak dinyatakan terverifikasi secara terpisah.

## Bukti PASS — 7 November 2026

Pemilik telah menjalankan tes di commit `45ae8df1b11263ab0b23ce57b3c7f2ca8ae70cd7` dan membagikan output **101/101 QA offline PASS** serta Docker **M-077–M-105 77/77 HTTP PASS**, termasuk **M-105 3/3 PASS**. SQL fixture M-105 berhasil dipasang, penolakan baca/tulis langsung ke tabel staf/sesi/scope dan penolakan pemanggilan helper lama terbukti lewat HTTP, sedangkan RPC guarded M-104 tetap dapat digunakan dengan scope sintetis sah. Kontainer dan jaringan Docker dibersihkan setelah pengujian.

Output PASS tersebut terbatas pada **database Docker internal sementara**, bukan perubahan keamanan yang telah diterapkan pada Supabase sekolah. Status siap Production dan semua persetujuan tetap FALSE.

## Ancaman tambahan sesudah M-104

M-104 berhasil mencabut DML langsung pada tabel `journals` dan `journal_students` serta EXECUTE RPC create/replace lama dalam PostgreSQL sintetis. Tetapi fixture identitas dan scope lama masih memberi `service_role` kemampuan melakukan DML pada `m042_audit_prototype.staff_identities`, `m047_staff_sessions`, dan `m049_staff_student_scopes`. Kredensial service role yang disalahgunakan dapat menyisipkan sesi atau mengubah grant, lalu menggunakan fungsi guarded M-104 dengan konteks palsu. Memeriksa `grant_kind='manage'` di dalam fungsi M-104 saja belum cukup apabila pemanggil juga dapat memodifikasi tabel grant.

Sumber asli izin ada pada M-042, M-047, dan M-049, dan dipertahankan untuk seluruh pengujian historis. Pencabutan hanya dipasang **setelah M-104 PASS**, sehingga tidak merusak kontrol negatif/positif sebelumnya.

## Perubahan yang disiapkan

- `tests/fixtures/m105-private-staff-scope-privileges.sql` mencabut **SELECT/INSERT/UPDATE/DELETE** langsung service_role atas tiga tabel identitas/sesi/grant sintetis, termasuk **UPDATE tingkat kolom `m047_staff_sessions.revoked_at`** yang diberikan terpisah oleh M-047. Setelah pencabutan, `has_any_column_privilege(...,'UPDATE')` wajib false. EXECUTE helper penerbitan, pencabutan, resolusi sesi dan akses scope lama yang masih memakai `SECURITY INVOKER` juga dicabut.
- Pemeriksaan SQL `has_table_privilege` dan `has_function_privilege` bersifat fail-closed: instalasi gagal jika role masih punya hak efektif. Menjaga `EXECUTE` hanya pada `m104_guarded_journal_write` untuk jalur yang diuji di milestone ini, dan menjaga SELECT audit M-104 untuk readback.
- `tests/m105-private-staff-scope-postgrest.test.mjs` memiliki tiga tes HTTP: direct REST GET/POST/PATCH/DELETE tabel sesi/grant ditolak; semua RPC helper lama ditolak; sedangkan M-104 tetap bisa create jurnal sintetis siswa C yang sah, dengan audit aktor yang tepat, dan tetap menolak siswa D dan sesi auditor.
- `tests/m105-private-staff-scope-contract.test.mjs` memiliki tiga tes offline untuk asal-usul izin lama, privilege cutover dan urutan Docker, serta produksi yang terus fail-closed.

## Batas bukti dan next gate

Ini belum membuktikan keamanan sistem nyata. M-105 masih memakai fungsi `SECURITY DEFINER` milik postgres superuser, JWT service_role sintetis, dan sesi M-047 yang diterbitkan oleh fixture. Browser cookie staf, CSRF, mapped identity asli, pemilik SQL non-BYPASSRLS, audit immutability, seluruh master penulis aktif, RLS Production, dan penggunaan fungsi di route nyata tetap belum disahkan. Akses service_role harus dipisahkan dari klien publik dan tidak dapat dianggap pengganti autentikasi staf.

**Hasil terbukti:** QA offline **101/101 PASS** dan HTTP Docker **77/77 PASS** pada commit M-105 di atas. Tidak ada migrasi aktif yang disebarkan.

**Production tetap BLOCKED.** PR #3 tetap Draft; semua 10 writer M-095 dan semua 14 release gate M-090 tetap false. Tidak ada perubahan database sekolah, endpoint jurnal asli, laporan konselor `submitted` (tetap DRAF INTERNAL orang tua), atau desain PDF/Excel.
