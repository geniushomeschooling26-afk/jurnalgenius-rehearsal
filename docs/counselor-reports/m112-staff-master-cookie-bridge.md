# M-112 — Jembatan Cookie Staf ke Transaksi Master Privat (Docker-only)

**8 November 2026.** Pemilik memberikan log M-111 **126/126 offline PASS**, **97/97 HTTP Docker PASS** pada commit `1acf6843aaff8091182be2a84d4e12770fb15032`. M-112 membangun jembatan dorman yang hanya diuji dengan dependency injection, bukan mengaktifkan endpoint sekolah.

## Alur yang diuji
1. Permintaan POST guru/mapel atau PATCH guru/mapel/status harus memiliki rute kanonis, method benar, `Origin` HTTPS yang cocok, `Sec-Fetch-Site: same-origin`, cookie `__Host-jg_staff_session`, dan token CSRF terikat cookie.
2. Peran `academic_admin` dan sesi staf individual diverifikasi dari store DB. Sesi auditor, invalid, expired, atau role-changed ditolak.
3. Body hanya boleh berisi field master yang diperlukan, `requestId`, dan `expectedEpoch` (optimistic concurrency); ID objek berasal **hanya dari URL**. Identitas aktor, digest sesi, serta metadata fanout tidak boleh dikirim oleh browser.
4. Validator kode dan nama memakai helper aktif `validateTeacherWrite` / `validateSubjectWrite`, tanpa **GET duplicate preflight** yang rentan balapan.
5. Digunakan satu panggilan ke `public.m108_guarded_master_write` yang meneruskan ke SECURITY DEFINER non-BYPASSRLS privat M-108 dengan pemeriksaan sesi, global grant, master epoch, fanout, dan durable actor audit dalam transaksi sama.
6. HTTP menguji downgrade peran **setelah aplikasi menyatakan cookie valid tetapi sebelum RPC database**. RPC harus menolak, audit/epoch tidak berubah, dan role restore tidak menghidupkan sesi lama.

**Batas keamanan:** Resolver `m112_resolve_staff_session` memakai function-owner `m108_master_owner` privat dan RLS, dipanggil hanya oleh JWT service pada Docker. Tidak ada helper browser untuk membuat identitas. Sesi dan digest di fixture merupakan sintetis.

## Yang belum dilakukan
- Enam endpoint admin guru/mapel yang aktif belum diubah, tidak ada login individual yang dipasang secara publik.
- Belum ada distribusi `expectedEpoch` dan mekanisme `requestId` idempoten pada UI sekolah.
- Kesetaraan Unicode/kolasi untuk nama belum dipastikan; audit data sekolah aktual belum dijalankan.
- Production membutuhkan rencana perubahan grant, tabel, migrasi, monitoring, rollback dan semua persetujuan keamanan lain.
- Laporan PDF/Excel tidak diubah, dan konselor `submitted` tetap otomatis ikut draf laporan orang tua.

Target QA M-112 (belum PASS): **131/131 offline** (126+5) dan **101/101 HTTP Docker** (97+4).

**Production tetap BLOCKED.** Semua 10 gate M-095 dan 14 gate M-090 masih false; PR #3 tetap Draft.
