# M-104 — Scoped journal create/replace (Docker disposable only)

**7 November 2026.** Log pemilik pada commit `a9ff37d081bb6013dc9d00385861adda820cebc6` membuktikan **94/94 offline PASS** dan **69/69 HTTP Docker PASS** sampai M-103. M-103 mengonfirmasi bypass yang nyata pada simulasi: direct REST DML `service_role` dapat mengubah journal/membership, dan RPC `SECURITY DEFINER` lama dapat melakukan create/replace tanpa M-059 gate. **M-104 belum lulus QA** hingga log runtime pemilik membuktikannya.

## Koreksi dari log pengguna — 7 November 2026

- Pemilik menjalankan QA pada commit `f7965f69899923f4718e49b54d0cf3c16f6453b6`. **Offline 97/98 PASS**, satu tes M-104 gagal dengan `M104_UNSAFE_JOURNAL_MEMBERSHIP_LOCK_ORDER` karena token mencari teks `\\n` literal di antara `then` dan komentar CAS, bukan baris baru. Assertion kini berlabuh pada pemeriksaan CAS nyata (`if v_current_revision<>p_expected_revision then`) setelah gate, bukan pada whitespace komentar.
- Docker M-077 sampai M-103 kembali **69/69 HTTP PASS**, termasuk M-103 5/5. M-104 fixture mulai dipasang, tetapi `CREATE FUNCTION` berhenti dengan kesalahan sintaks `missing "THEN" at end of SQL expression` dekat `FOR SHARE`. Pemeriksaan sumber menemukan penyebab sebenarnya lebih awal: string pola `tanggal` hilang penutup `$'` dan konten SQL setelah `NOTIFY` terduplikasi. Hal ini berasal dari substitusi teks yang menafsirkan `$'` sebagai token *replacement suffix*, bukan akibat desain kunci `FOR SHARE`.
- Koreksi mengembalikan ekspresi `'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`, memangkas konten ganda setelah `COMMIT; NOTIFY`, dan menambah pemeriksaan offline untuk terminasi pola tanggal, tepat satu definisi fungsi, satu `COMMIT`, satu `NOTIFY`, dan akhir SQL bersih.
- **M-104 masih BELUM PASS runtime.** Log M-104 5 tes HTTP belum berjalan karena instalasi sebelumnya gagal. Angka target QA **98/98 offline dan 74/74 HTTP Docker** hanya dinyatakan lulus setelah pengujian ulang.

## Hasil akhir M-104 — konfirmasi 7 November 2026

Pengguna melaporkan keluaran akhir runner **`M-104 PASS: scoped journal create and replace, deny bypass, atomic rollback.`** pada commit `3091d2452caeb53d83ee5fa862ac8ee65371142d`. Runner telah menyelesaikan dan membersihkan kontainer serta jaringan Docker. Ini membuktikan tahapan HTTP Docker termasuk seluruh 5 tes M-104 lulus. Ringkasan QA offline terbaru 98/98 tidak terlihat pada potongan pesan akhir, sehingga jangan menambahkan klaim terverifikasi untuk offline tanpa log tersebut.

M-104 tetap **test-only**, dengan definer postgres superuser, sementara izin langsung service_role atas tabel staf/sesi/scope sintetis M-042/M-047/M-049 belum dicabut oleh M-104. M-105 berikutnya menguji isolasi privilege ini secara terpisah.

## Perubahan Docker-only

- Fixture `tests/fixtures/m104-scoped-journal-writer-cutover.sql` hanya dimuat **setelah M-103 PASS**. Mencabut service_role `INSERT/UPDATE/DELETE` pada `journals` dan `journal_students` serta `EXECUTE` pada kedua RPC `create_journal_from_payload` dan `update_journal_from_payload`. `SELECT` tetap tersedia untuk verifikasi.
- Fungsi `m104_guarded_journal_write` beroperasi sebagai **postgres-owned SECURITY DEFINER Docker test only**. Ini sengaja memanfaatkan validasi legacy RPC setelah menutup akses service_role langsung, **bukan** rancangan owner aman untuk Supabase Production.
- Sebelum menulis: verifikasi sesi sintetis, peran `academic_admin`, auth epoch, waktu berlaku/revocation; kunci baris sesi/staf dengan `FOR SHARE`, kunci master epoch M-082, lalu ambil advisory transaction mutex atas session key lama/baru **dalam urutan alfabetis** sebelum mengakses anggota jurnal.
- Untuk replace: kunci baris jurnal dengan `FOR UPDATE`, ambil identitas anggota awal dan tanggal lama. Validasi siswa baru berdasarkan `students.code + category`, susun UUID **sorted unique(old ∪ new)**, kunci setiap grant `manage`, kemudian setiap student gate M-059 dalam urutan sama. Periksa CAS `sheet_sync_revision` dan revalidasi keanggotaan sebelum memanggil RPC lama.
- Untuk create: mutex identitas session key juga melindungi jurnal yang **belum ada**, agar dua pemanggil kerja sama tidak menyisipkan session key yang sama di luar lock. Database tetap memiliki unique constraint untuk session key.
- Jika legacy RPC berhasil, tambah revisi seluruh gate siswa terdampak dan tulis `m104_journal_write_audits` dengan actor ID, request ID unik, journal ID, old/new months dan semua siswa terdampak dalam **transaksi yang sama**. Bentrokan audit `23505` harus membatalkan parent journal, children, gate, dan trigger audit legacy.
- Fixture menyisipkan siswa C/D sintetis baru pada Docker; staf admin A mendapat scope A, B, C dan **tidak** D, agar test denied/out-of-scope tidak dibuat-buat. Semua hanya berada di PostgreSQL internal sementara dan dihapus saat runner selesai.

## Bukti yang harus lulus

`tests/m104-scoped-journal-writer-postgrest.test.mjs` mencakup **5 tes HTTP**:
1. Denial direct POST/PATCH/DELETE jurnal/membership dan old RPC, denied anonymous; SELECT tetap terbaca.
2. Out-of-scope D ditolak, create A+B diterima dan audit + revisions tercatat.
3. Replace A+B → A pada November → Desember, **B yang dihapus tetap terkunci**; audit dua bulan dan stale CAS gagal.
4. Audit request ID duplikat `23505` membatalkan create serta revisi gate.
5. Holder gate B menahan replace yang menghapus B; penulis sesi lain berisi hanya siswa C harus tetap bisa berjalan.

Tes kontrak offline memastikan fixture tidak pernah masuk migrasi aktif/endpoint, runner menempatkan M-104 setelah M-103, dan semua gate rilis tetap false.

## Batas bukti

M-104 masih belum membuktikan semua penulis aktif ikut protokol: ada write master guru/mapel yang belum dikoordinasikan, fungsi definer test masih milik superuser, dan perubahan langsung pada audit legacy `journal_audit_logs` belum ditutup. Tidak ada cookie staf individual dari endpoint jurnal aktif dalam pengujian ini. Integrasi route nyata, RLS least privilege, concurrency lebih luas, lock wait/timeouts, risiko deadlock, serta audit immutable harus diuji di lingkungan yang disetujui kemudian.

**Target historis M-104: QA offline 98/98 (ringkasan terbaru belum diterima); HTTP Docker 74/74 (runner telah mencapai M-104 PASS).** M-103 tetap baseline 94/94 offline dan 69/69 HTTP yang sudah terbukti. Jangan menyatakan M-104 PASS hanya dari commit atau tes sumber.

**Production tetap BLOCKED.** PR #3 tetap Draft, 10 source-writer M-095 belum disetujui, 14 M-090 release gates false. Tidak boleh deploy migrasi, ubah login, aktifkan endpoint jurnal aman yang belum teruji, merge PR, atau menyentuh database sekolah. Laporan konselor `submitted` tetap muncul otomatis pada DRAF INTERNAL orang tua tanpa verifikasi akademik baru. Desain PDF/Excel tetap.
