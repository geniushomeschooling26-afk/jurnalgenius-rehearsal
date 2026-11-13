# M-103 — HTTP baseline RPC jurnal lama (Docker disposable, bukan cutover)

**6 November 2026.** M-102 offline **91/91 PASS** berdasarkan log pengguna. M-101 sebelumnya HTTP Docker **64/64 PASS**. M-103 menambah bukti HTTP apakah kedua RPC lama benar-benar bekerja dan apakah penulisan langsung `service_role` melewati koordinasi penulis M-081. **Hasil akhirnya sudah diverifikasi pemilik: M-103 5/5 HTTP PASS pada 7 November 2026; lihat bukti di bawah.**

## Hasil terverifikasi pemilik — 7 November 2026

Log PowerShell pada commit `a9ff37d081bb6013dc9d00385861adda820cebc6` membuktikan **94/94 QA offline PASS** dan **69/69 HTTP Docker PASS**, termasuk **M-103 5/5 PASS**. Hasilnya menegaskan baseline **bypass penulisan jurnal lama benar-benar terbuka**: service_role dapat menjalankan RPC create/replace dan direct journal/member DML tanpa gate per-student. Kedua RPC kemudian menjadi target penolakan pada M-104 Docker-only. Setelah pengujian, runner menghapus kontainer dan network sementara.

Angka pada paragraf target historis berikut adalah angka sebelum pengujian, bukan pekerjaan yang masih menunggu. M-104 belum memiliki bukti PASS runtime.

## Ruang lingkup

- Gunakan migrasi `supabase/migrations/20260810000200_create_journal_rpc.sql` dan `20260810000300_update_journal_rpc.sql` yang sudah ada, **hanya setelah seluruh tes M-101 selesai**, di Postgres disposable Docker yang sama.
- Gunakan akun `service_role` JWT sintetis dari jaringan internal Docker, siswa/teacher/subject fiktif M-010; jangan gunakan cookie staf sungguhan, Supabase sekolah, atau kredensial nyata.
- Tes create mendemonstrasikan RPC lama memproses siswa A+B, menolak session key duplikat, dan menolak anonymous.
- Tes direct journal PATCH dan direct `journal_students` PATCH/DELETE/POST membuktikan bypass yang **masih terbuka** pada baseline sebelum pencabutan hak. Ini tes pengungkapan risiko, bukan ekspektasi keamanan Production.
- Tes replace mengubah November 2027 ke Desember 2027 sekaligus menghapus siswa B; memeriksa revisi gate A+B dan master epoch **tidak** ikut berubah. Trigger `journal_audit_logs` bukan audit staf individual yang terverifikasi.
- Tes payload tidak valid, sesi tidak ditemukan, dan konsistensi akhir memastikan tidak ada operasi tambahan akibat kasus penolakan.
- Runner tidak mengubah migrasi aktif, handler jurnal, izin nyata, status gate M-095/M-090 atau desain laporan. Total arsip sintetis publik yang dipastikan runner tetap **13**.

## Koreksi QA setelah log 7 November 2026

- Pada HEAD awal M-103 `f409b8b`, pengguna melaporkan **93/94 offline PASS**. Kegagalan tunggal bukan defect database: tes kontrak M-102 masih mengharapkan kedua migrasi tidak dimuat runner, padahal M-103 kini memasangnya setelah M-101. Kontrak M-102 diperbaiki untuk mengharuskan urutan M-101 → migrasi create → migrasi replace → tes HTTP M-103; ini bukan klaim cutover aman.
- Docker sebelumnya menyelesaikan **64/64 HTTP M-077–M-101**. Pada M-103, create pertama mengembalikan `TEACHER_NOT_FOUND`. M-082 telah mengganti nama guru sintetis (termasuk kontrol bypass), jadi `Pengajar M010` dari data seed awal tidak lagi valid. Empat tes berikutnya gagal karena jurnal sintetis belum sempat dibuat; hasil M-103 pada log itu **0/5, masih BLOCKED**, bukan bukti kegagalan transaksi jurnal.
- Tes HTTP kini mengambil **nama guru, nama mapel, kode/kategori/nama siswa dan status aktif** berdasarkan UUID sintetis dari database uji yang sama sebelum memanggil RPC. M-096 juga mengganti nama siswa A; tidak boleh menganggap label siswa awal tetap berlaku.
- Tambahkan kontrak offline yang memeriksa bahwa hidrasi data sumber tetap ada. Semua revisi hanya pada tes, kontrak, dan dokumentasi PR Draft. Tidak ada database sekolah, API aktif, izin Production, atau desain laporan yang diubah.
- **Target setelah koreksi** tetap 94/94 QA offline dan 69/69 HTTP Docker; belum PASS hingga output pengujian ulang dari HEAD terbaru diberikan.

## Target dan tindakan setelah tes

Setelah 3 tes kontrak offline baru, **target QA offline 94/94**. Setelah 5 tes HTTP baru, **target HTTP Docker 69/69** (64 sebelumnya + 5). Angka ini hanya target, bukan hasil terkonfirmasi.

Jika semua tes M-103 PASS, langkah berikutnya **M-104 (Docker-only)** adalah cutover kedua RPC lama: cabut direct DML/EXECUTE yang terbukti, jalankan penulis baru dengan scoped staff authorization, kunci identitas sesi jurnal dan gabungan seluruh student IDs `old∪new` dalam urutan deterministik; verifikasi tanggal lama/baru, audit aktor atomik, rollback dan concurrency. Identitas baru untuk create harus diserialisasi sebelum baris jurnal ada. Tidak cukup sekadar `SELECT FOR UPDATE` pada jurnal yang belum dibuat.

**Production tetap BLOCKED.** PR #3 Draft. Semua 10 writer M-095 dan 14 release gate M-090 tetap false sampai bukti live yang terpisah dan izin owner. Counselor `submitted` tetap masuk DRAF INTERNAL orang tua tanpa persetujuan akademik baru; PDF/Excel tidak berubah.
