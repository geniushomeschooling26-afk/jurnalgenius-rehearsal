# M-114 — Pengalihan Enam Endpoint Guru/Mapel ke Sesi Staf (Preview-only, belum aktif)

**8 November 2026.** Bukti dari pengguna: M-113 **135/135 offline PASS** dan **105/105 HTTP Docker PASS** pada `b3914d0b093cb958447a6bd6097f4d5f8f1ff6ae`.

## Yang kini terhubung di kode aplikasi

Enam handler yang benar-benar berada di `server/api/admin/teachers*` dan `subjects*` sudah memiliki pilihan jalur tulis M-112/M-113. `POST` create serta `PATCH` update/status mengalihkan ke `staffMasterPreviewCutover.js` **sebelum** otorisasi admin legacy. **GET masih menggunakan admin legacy.**

`JG_STAFF_MASTER_CUTOVER` tidak diset => tidak ada perubahan perilaku aplikasi. Jika diisi nilai apa pun, semua enam jalur penulisan masuk guard, **tidak boleh fallback** ke DML legacy. Guard hanya mengizinkan nilai tepat `preview` bersama `VERCEL_ENV=preview`, URL Supabase Preview yang dipin, asal HTTPS yang dipin, kunci server, dan rahasia CSRF terpisah. Production selalu 503 walaupun ada salah konfigurasi flag.

Alur Preview yang dijaga: request origin/CSRF/cookie → resolusi sesi staf dari `rpc/m112_resolve_staff_session` → limiter (degraded ditolak) → satu transaksi `rpc/m113_master_write_with_row` → respons guru/mapel aktif. Tidak ada `GET` duplicate preflight dan tidak ada aktor/digest yang berasal dari browser. Hasil write tetap menggunakan `teacher` atau `subject`, timestamp, `source` dan `databaseDurationMs` yang dibutuhkan UI.

## Belum bisa dinyalakan

- Dua RPC `m112_resolve_staff_session` dan `m113_master_write_with_row` **masih fixture test-only**. **DILARANG** memindahkan fixture Docker menjadi migrasi staging/Production tanpa desain ulang, pemeriksaan RLS, skema sesi, audit data, migrasi terurut, rollback, dan persetujuan terpisah.
- Login staf OIDC yang benar, GET staf individual, `expectedEpoch`, `requestId` dan header CSRF pada UI belum tersedia. **Jangan set `JG_STAFF_MASTER_CUTOVER` di Vercel**. Tidak ada deployment atau database write yang dilakukan oleh milestone ini.
- Supabase Preview `jbalmcdlclnipljkurpe.supabase.co` tetap dipisah dari Production; route build saja tidak membuktikan privilege/identitas real siap. Setelah masa transisi, jalur shared admin dan DML langsung harus dihapus hanya bila seluruh pemakai sudah bermigrasi.
- Urutan commit/rollback, data label lama berhuruf kapital, kesetaraan Unicode/kolasi dan koordinasi delapan sumber penulisan lain tetap diblokir. Arsip belum siap dipublikasikan. Template PDF/Excel tidak diubah; konselor `submitted` tetap otomatis masuk draf internal laporan orang tua tanpa approval tambahan.

**M-114 bukan aktivasi rilis.** Target QA offline **140/140**; pengujian HTTP Docker M-113 tetap baseline **105/105** dan **tidak perlu dijalankan ulang** hanya untuk milestone ini jika QA offline sukses. Tes baru membuktikan jalur handler dan isolasi Preview secara terpisah tanpa data sekolah.

**Production tetap BLOCKED.** Semua sepuluh gate writer M-095 dan empat belas release gate M-090 tetap false; PR #3 Draft.
