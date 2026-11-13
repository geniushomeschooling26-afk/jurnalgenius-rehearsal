# M-109 — Role Epoch, Sesi Kedaluwarsa, dan Rollback Master

**7 November 2026.** Pemilik melaporkan commit `d762226bc476c9542f0ff7ca9ce6dfee894e9078` **113/113 offline PASS** dan **88/88 HTTP Docker PASS**, tanpa fail atau skip. M-108 menguji owner master non-superuser, pembatasan RLS, audit rollback, pencabutan grant master, dan pencabutan sesi. Semua hasil berasal dari lingkungan **Docker sementara** dan identitas sintetis.

## Bukti tambahan M-109 (belum diverifikasi runtime)

- Menjalankan fixture `tests/fixtures/m109-master-role-epoch-races.sql` **hanya setelah seluruh pengujian HTTP M-108**, saat sesi `9...` sudah dicabut dan global grant mapel telah dihapus.
- Memasang sesi admin sintetis valid `8...` dan sesi dengan masa berlaku lampau `6...`, keduanya dengan identitas dan auth epoch hasil pembacaan database; tidak ada pemilihan actor bebas.
- Saat penulis master non-superuser sudah memperoleh lock sesi, peran, dan izin, perubahan `academic_admin → academic_auditor` harus menunggu. Setelah transaksi selesai, peran auditor menolak tulisan berikutnya.
- Pemulihan peran menjadi admin meningkatkan `m047_auth_epoch` secara **monotonik**, sehingga sesi lama tetap tidak berlaku. Baru sesi sintetis `7...` yang diterbitkan setelah pemulihan boleh menulis.
- Memasukkan audit request-id lama dengan held writer, bersamaan perubahan peran. Konflik audit harus membatalkan epoch dan source master; role downgrade baru selesai setelah rollback; sesi lama harus langsung ditolak. Setelah role kembali dipulihkan, hanya sesi sintetis baru `5...` yang boleh menulis.
- Uji negative: sesi kadaluarsa/tercabut, auditor, sesi tak dikenal, helper anonymous, role tidak valid, serta akses langsung tabel sesi.
- Helper mengubah peran dan menerbitkan sesi memakai owner postgres khusus Docker, target identitas tetap sintetis. **Bukan jalur otorisasi Production**; tidak boleh dipindahkan ke Supabase sekolah.

## Batasan dan release

M-109 masih menguji data dan role sintetis, tidak melakukan cutover kode admin aktif, pengelolaan kredensial staf sungguhan, atau verifikasi lintas seluruh sumber laporan. Tes race memerlukan Docker PostgreSQL dan PostgREST. Tidak ada deployment, migrasi, pergantian UI PDF/Excel, ataupun verifikasi baru untuk `counselor submitted`.

**Target, bukan PASS:** 117/117 offline (baseline 113 +4); HTTP Docker 93/93 (baseline 88 +5). Jangan mengubah status sampai pemilik menyuplai log.

**Production tetap BLOCKED.** PR #3 Draft, 10 M-095 production writer gates dan 14 M-090 archive release gates tetap false.
