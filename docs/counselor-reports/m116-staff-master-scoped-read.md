# M-116 — Pengalihan Baca Guru/Mapel ke Sesi Staf Preview (Default OFF)

**8 November 2026.** Hasil pengguna M-115: **148/148 QA offline PASS** dan **npm run build PASS** (123 modul). M-113 Docker **105/105** sebelumnya tetap baseline.

## Integrasi nyata

- `GET /api/admin/teachers` dan `GET /api/admin/subjects` kini mengambil jalur staf jika server meminta cutover atau browser mengirim header `X-JG-Staff-Mode` apa pun. Kedua GET **sebelum `requireAdminSession` bersama**. Mode tidak dikenal atau salah konfigurasi ditolak, tidak kembali ke jalur legacy.
- Keenam jalur POST/PATCH ditingkatkan: bila UI Preview meminta penulisan (header `X-JG-Staff-Mode: preview`) tetapi flag server belum diatur, handler beralih ke guard yang selalu 503, **bukan ke service_role direct DML legacy**. Ini menutup ketidaksinkronan flag UI/server M-114/M-115.
- UI guru/mapel memakai header yang sama pada GET dan pada enam POST/PATCH Preview. UI tanpa `VITE_JG_STAFF_MASTER_UI_MODE` tetap menggunakan jalur legacy tanpa perubahan desain.
- Read guard server membatasi `VERCEL_ENV=preview`, URL Supabase Preview tetap, `Host` HTTPS yang sesuai, Fetch Metadata same-origin, cookie opaque `__Host-jg_staff_session` tepat satu, limit per sesi, format request dan tanpa parameter query.
- **Kontrak DB yang dituju:** `rpc/m116_master_list_for_staff({p_session_digest,p_resource})` harus secara *atomik* memverifikasi sesi staf individual, epoch otorisasi, role aktif dan **grant global master**, kemudian membaca sumber guru/mapel di transaksi yang sama (tanpa SELECT service_role terpisah sesudah preflight), memakai pemilik SQL least privilege. Di sisi kode aplikasi, hasil harus cocok `{success:true,resource,staffRole:'academic_admin',actorId,masterEpoch,records}`. DTO lama dipertahankan (`teachers`/`subjects`, `source`, `databaseDurationMs`).
- Normalisasi respons menolak record palsu, slug uppercase, duplikasi, nama tidak valid, timestamp rusak, role/aktor/epoch salah, dan daftar yang terlalu panjang. Catatan: pemeriksaan actor UUID tidak *membuktikan* asal data; database RPC harus memberikan jaminan otorisasi.

## Blokir sebelum aktivasi

**Jangan membuat/mengaktifkan flag** `JG_STAFF_MASTER_CUTOVER` dan `VITE_JG_STAFF_MASTER_UI_MODE`. Fungsi `m116_master_list_for_staff` **belum ada di database Preview/Production**; identitas login staf individual, rancangan RLS, migrasi review, pemeriksaan data legacy dan strategi rollback belum diselesaikan. M-112, M-113, M-082 masih fixture disposable Docker dan **tidak boleh langsung dipasang**. Bila flag diaktifkan sekarang, permintaan ditolak; tidak ada kenaikan hak akses.

Tidak ada SQL migration, deployment, perubahan PDF/Excel, atau langkah approval baru untuk laporan konselor submitted. Alur konselor tetap masuk draf orang tua otomatis.

QA M-116: **8 tes offline baru**, target total **156/156**, perlu `npm run build`. HTTP Docker tetap baseline M-113 **105/105** tanpa perubahan fixture. **Production tetap BLOCKED** (10 writer approvals dan 14 archive gates belum disetujui), PR #3 tetap Draft.

Selanjutnya: desain dan review **OIDC login staf nyata** beserta pembatasan session-cookie, callback, logout, READ/WRITE grant di database non-Production; jangan menyebut M-116 sebagai autentikasi pengguna siap deploy.
