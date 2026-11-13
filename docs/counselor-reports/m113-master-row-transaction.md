# M-113 — Enam Operasi Master dan Bentuk Respons Sumber (Docker-only)

**8 November 2026.** Bukti M-112: **131/131 QA offline PASS**, **101/101 HTTP Docker PASS** pada commit `d813ff55950744dae6f0079d5bee523bc93ecce1` dan cleanup selesai.

## Tujuan

M-112 membuktikan cookie/CSRF dan penulis master untuk dua alur. M-113 melengkapi pembuktian keenam jalur penulisan: guru **create/update/status** dan mapel **create/update/status**, plus respons yang kompatibel dengan objek admin aktif (`id`, `code`, `name`, `isActive`, `createdAt`, `updatedAt`).

## Desain dan pembatas

- SQL **DOCKER-ONLY** `public.m113_master_write_with_row` adalah wrapper `SECURITY INVOKER`, hanya `service_role` memiliki EXECUTE. Wrapper memanggil M-108 penulis privat non-superuser yang telah diaudit, lalu mengembalikan satu baris sumber dari tabel guru/mapel **sebelum transaksi commit**. Tidak ada panggilan GET terpisah yang bisa membaca versi berbeda.
- Fitur `responseShape: 'record'` hanya diaktifkan lewat dependency injection dalam pengujian; **default tetap 'minimal'** dan M-112 yang sudah PASS tidak berubah perilaku.
- Bridge memvalidasi aktor, epoch, ID, status, slug lowercase, batas nama per tipe (guru 3–80; mapel 2–100), timestamp, dan kecocokan input pada operasi create/update. Field `source` dan `databaseDurationMs` mengikuti format endpoint lama.
- **Batas pembuktian penting:** pada operasi status, request memang tidak mengirim kode/nama. Adapter JS tidak dapat membedakan kode/nama yang **berubah menjadi nilai lain tetapi tetap valid secara sintaksis** bila callback database dipalsukan. Integritas nilai asli dijamin oleh `SELECT` tabel yang dilakukan SQL dalam **transaksi yang sama**, bukan oleh pembanding JS. Tes negatif hanya boleh menuntut penolakan format tidak kanonis dan atribut yang dapat diverifikasi. Integrasi dengan sumber transaksi selain wrapper DB ini tetap belum disetujui.
- Entri guru/mapel legacy dengan kode uppercase tidak memenuhi format kanonis adapter; perlu audit/migrasi data sebelum rilis Production, bukan mengubahnya otomatis di Docker.
- Sesi individual sintetis baru di-issue pada epoch terbaru setelah downgrade/restore M-112. Sesi lama yang stale tetap ditolak.
- Uji kasus negatif mencakup CAS epoch, balasan database palsu, REST langsung, auditor/anonymous denied (telah dibuktikan M-112) dan arsip laporan tidak berubah.
- Data kasus terdiri dari siswa/guru/mapel fiktif, database dan jaringan Docker sekali pakai.

## Pekerjaan yang masih diperlukan sebelum rilis

1. UI admin harus menggunakan `expectedEpoch` dan `requestId` yang dikeluarkan server; implementasi aman tetap memerlukan keputusan tentang distribusi epoch dan retry/idempotensi.
2. Identitas staf perorangan perlu disambungkan ke login sekolah yang benar; belum ada pemetaan akun sekolah ke grants nyata.
3. Audit data existing, casefold/Unicode, strategi rollback migrasi, dan seluruh jalur penulisan data lain belum diberi persetujuan.
4. Tidak ada perubahan pada enam endpoint sekolah aktif, koneksi Supabase Production, template PDF/Excel atau alur konselor `submitted` ke draf orang tua.

**M-113 belum runtime PASS.** Target **135/135 offline** (131+4) dan **105/105 HTTP Docker** (101+4).

**Production tetap BLOCKED** — 10 M-095 writer gates dan 14 M-090 archive gates masih false; PR #3 Draft.
