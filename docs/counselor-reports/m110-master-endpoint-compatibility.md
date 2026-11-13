# M-110 — Kompatibilitas Endpoint Master Guru/Mapel (Source-only)

**7 November 2026.** Pengguna telah memberikan bukti M-109 pada commit `56569ffdf61c3dd111152dd45b6661cc7cbc4c05`: **117/117 offline PASS**, **93/93 HTTP Docker PASS**, nol gagal/dilewati, kontainer dan jaringan dibersihkan. Semua hasil itu hanya berlaku untuk data sintetis Docker.

## Mengapa tidak langsung mengaktifkan M-108

M-107–M-109 memvalidasi writer database **di Docker**; enam endpoint sekolah yang aktif masih menggunakan shared admin session dan `supabaseRest` langsung. M-110 memeriksa kompatibilitas yang hilang sebelum menyusun dormant bridge atau cutover.

| Kriteria | Endpoint saat ini | Pilot RPC M-107–M-109 | Dampak |
|---|---|---|---|
| Kode guru | Normalisasi slug lowercase, misalnya `Guru Matematika-01` → `guru-matematika-01` | Ekspresi `^[A-Z][A-Z0-9-]+$` untuk kode guru | Nilai valid di UI ditolak oleh pilot |
| Nama guru | 3–80 karakter | 2–100 karakter | Validasi tidak setara |
| Kode mapel | Slug lowercase, mis. `mata-pelajaran-2026` | Slug lowercase | Bentuk dasarnya cocok, tetapi bukan bukti kontrak menyeluruh |
| Duplikat | `GET` lalu `POST/PATCH`, nama dibandingkan case-insensitive | Index `UNIQUE` teks asli dan mutasi transaksional | Case-fold tidak setara, dan preflight `GET` mengalami TOCTOU |
| Identitas dan sesi | Cookie bersama admin lama, bukan perorangan | Digest sesi staf individual, role/auth epoch, grant global di-lock | Tidak boleh meneruskan identitas yang tidak diverifikasi |
| Konsistensi dan audit | `POST/PATCH` tabel langsung | Expected master epoch, transaksi master, fanout, actor audit | Semua penulis dan pembaca sumber harus ikut satu protokol |
| Balasan | Objek guru/mapel (id, code, name, status, timestamps) | `masterId`, `masterEpoch`, `actorId`, `affectedStudents`, `affectedMonths` | Perlu adapter respons yang tidak mengarang metadata |
| Enam route aktif | 3 route guru + 3 route mapel | RPC masih pilot test-only | Mengubah route sekarang akan melewati release gate |

## Kesimpulan teknik dan keputusan terbuka

1. Tentukan satu **aturan kode guru kanonis**, termasuk kompatibilitas data lama. Karena endpoint aktif saat ini menggunakan lowercase, kandidat yang paling kecil perubahan UI-nya adalah mengubah **kontrak RPC ke lowercase**, bukan diam-diam mengubah data sekolah. Ini **usulan**, bukan persetujuan migrasi.
2. Tentukan panjang nama guru yang konsisten. Uji karakter Unicode, ruang berulang, dan trailing whitespace dengan input UI.
3. Terapkan penolakan duplikat case-fold **secara atomik di database** berdasarkan kebijakan yang ditinjau, bukan hanya `GET` preflight yang dapat balapan; jangan menambahkan constraint ke school DB sebelum audit data eksisting.
4. Tambahkan path penulis baru hanya setelah staf individual memiliki session cookie, CSRF, origin, rate limiter, epoch CAS, actor audit, serta lock grant global dalam transaksi DB yang sama.
5. Jaga respons sumber dan fanout; `snapshot`/parent draft harus dibangun dari referensi yang konsisten, bukan label guru/mapel cache yang lama.
6. Jangan menyamakan hasil Docker `NOBYPASSRLS` dengan persetujuan Production. Semua M-095 dan M-090 gates harus dievaluasi kembali.

**M-110 belum menyambungkan endpoint ke RPC**; ini inventaris pemeriksaan **source-only**, tidak ada migrasi, tidak ada modifikasi berkas `server/api/admin/**`, tidak ada perubahan pada database sekolah, UI, PDF/Excel atau preview keluarga. Konselor `submitted` tetap otomatis masuk draf internal orang tua tanpa verifikasi akademik baru.

Target berikutnya sesudah perubahan ini **122/122 QA offline** (117 lama +5 tes baru). Total HTTP Docker terdahulu **93/93 PASS**, tidak ada penambahan suite Docker M-110. Angka 122 adalah target, **belum PASS**.

**Production tetap BLOCKED**; PR #3 Draft; 10 writer gates M-095 dan 14 release gates M-090 tetap false.
