# M-111 — Master guru/mapel: kontrak kanonis dan unik database (Docker-only)

**8 November 2026.** Hasil pengguna M-110: **122/122 offline PASS**, dengan baseline terakhir **93/93 HTTP Docker PASS** melalui M-109. M-111 adalah langkah penyelarasan kode dan batas nama dalam prototipe database, bukan persetujuan rilis.

## Yang berubah
- Kode **guru dan mapel** distandarkan menjadi slug lowercase 1–60 karakter, sesuai normalisasi API admin saat ini. Sebelumnya penulis Docker M-107 meminta uppercase untuk guru.
- Validasi nama **guru 3–80** dan **mapel 2–100**, agar hasil normalisasi endpoint tidak ditolak karena ketidaksesuaian panjang.
- Menambah empat indeks `UNIQUE` ekspresi `lower(code)` dan `lower(name)` hanya di Docker untuk kedua tabel. Duplikat kapital ditolak secara atomik oleh database, bukan cuma pemeriksaan GET sebelum POST/PATCH yang rawan race.
- Preflight menolak nama atau kode sumber yang telah bentrok menurut `lower(...)`; tidak ada penghapusan atau normalisasi data otomatis. Dua baris sintetis berkode uppercase membuktikan benturan dengan pengajuan lowercase.
- Fungsi penulis master tetap berada di skema privat sebagai SECURITY DEFINER milik `m108_master_owner` tanpa SUPERUSER/BYPASSRLS. Penguncian sesi/staf/grant, CAS epoch, fanout lintas siswa, audit dalam transaksi, dan pencabutan hak DML langsung tidak berubah.
- Suite HTTP baru sesudah M-109 membuktikan keberhasilan kode lowercase, penolakan input, constraint unik, rollback dan fanout tanpa mengubah arsip.

## Masih perlu sebelum Production
- `lower(text)` mengikuti **kolasi** PostgreSQL. Aturan untuk seluruh Unicode/locale JavaScript `toLocaleLowerCase('id-ID')` belum dibuktikan setara; pengujian DB berfokus pada nama/kode ASCII.
- Audit data guru/mapel sekolah yang nyata dan rencana migrasi kode lama perlu ditinjau sebelum aturan tersebut menjadi kebijakan Production. Tidak ada migrasi ke database sekolah.
- Belum ada integrasi sesi staf individual atau pemetaan hasil RPC ke respons admin, dan enam route penulis admin aktif tetap belum berubah.
- Konselor `submitted` tetap otomatis masuk draf internal laporan orang tua. Template PDF/Excel tidak berubah.

## Status dan target
M-111 **belum PASS** hingga log pengguna tersedia. Target: **126/126 offline** (122 + 4) dan **97/97 HTTP Docker** (93 + 4), semuanya sintetis dan sementara.

**Production tetap BLOCKED.** Sepuluh gate M-095 dan empat belas gate M-090 masih false; PR #3 tetap Draft.
