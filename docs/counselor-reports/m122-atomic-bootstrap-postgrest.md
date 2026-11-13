# M-122 — PostgreSQL/PostgREST sungguhan: sesi, grant dan epoch bootstrap atomik

**8 November 2026.** Baseline yang telah dibuktikan pengguna: M-121 **5/5 PASS**, QA offline **187/187 PASS**, build Vite **PASS** (123 modul). **Ini bukan bukti Docker/PostgREST M-122 telah berjalan.**

## Pekerjaan M-122

Sebelum tahap ini M-121 baru memiliki kontrak SQL dan tes Node dengan RPC mock. M-122 memasang SQL `m121_master_bootstrap_for_staff` ke PostgreSQL 16 **disposable**, dengan PostgREST 12.2.8 dan Node 24 dalam jaringan Docker `--internal` milik `scripts/m077-local-postgrest-smoke.ps1`. Tidak ada koneksi jaringan ke Supabase sekolah, Preview atau Production.

- Runner harus lulus seluruh M-108 dan M-109 (termasuk bukti pencabutan global grant), M-111, M-112 dan M-113 **sebelum** memasang M-121 dan M-122.
- M-108 sengaja menghapus `subject` global grant untuk staf sintetis; M-109 membuktikan pencabutan tersebut, lalu **M-111 sudah mengembalikan izin itu** setelah seluruh tes negatif sebelumnya. Fixture M-122 kini memeriksa keberadaan grant `subject/manage` yang dikembalikan M-111 dan tidak melakukan INSERT kedua. Sesi M-112 yang lama sudah tidak valid akibat pembuktian perubahan role; M-122 hanya menggunakan sesi baru dari M-113. Semua perubahan tetap terbatas pada Docker, bukan data sekolah.
- Fungsi asli `public.m121_master_bootstrap_for_staff` mengembalikan actor/role/master epoch hanya jika sesi aktif, role + `auth_epoch` masih berlaku, dan **kedua** grant teacher+subject ada. Semua baris sesi, staf, grant dan epoch di-lock `FOR SHARE` dalam **satu** transaksi.
- Fixture M-122 menambahkan dua fungsi probe test-only: satu menahan transaksi setelah **memanggil fungsi M-121 asli**, dan satu mencabut **satu sesi sintetis tetap**. Setelah lock teramati, tes membuktikan pencabutan sesi serta grant tidak dapat mendahului transaksi bootstrap yang sedang berjalan.
- Tes juga menjalankan **handler HTTP M-121 yang asli** dengan transport PostgREST Docker, memastikan browser hanya menerima CSRF/role/epoch dan tidak menerima actor ID, digest, atau bearer token.
- Akses langsung anonim, sesi tidak sah, DML master serta pembacaan tabel sesi ditolak; jumlah 13 arsip sintetis tetap sama.

## Investigasi kegagalan pertama (8 November 2026)

Pemilik telah memverifikasi **M-122 offline 4/4 PASS**, QA offline **191/191 PASS**, build Vite **PASS** dan tahapan Docker sampai M-113 **PASS**. Pada versi awal M-122, fixture Docker berhenti sebelum pengujian HTTP dengan `M122_REQUIRES_PRIOR_SUBJECT_GRANT_REVOCATION`. Ini merupakan kontradiksi urutan fixture: M-111 sebelumnya sudah memulihkan grant setelah M-109 menyelesaikan kontrol pencabutan M-108. Patch memperbaiki preflight untuk **mewajibkan** grant sintetis tersedia dengan `grant_kind='manage'` (serta keberadaan fixture M-111/M-113), tanpa menambah hak akses. Audit urutan tambahan juga menemukan bahwa **M-112 sengaja mengubah role dua kali**, sehingga sesi M-112 (token sintetis 42–44) tidak sah sesudah M-112; M-113 lalu menerbitkan token baru 46 dan 47 dengan auth epoch terbaru. M-122 kini menggunakan kedua sesi M-113 yang masih aktif serta mewajibkan validitasnya pada preflight. Pencabutan M-122 hanya memakai digest tetap sesi M-113 46. Fase M-122 HTTP tetap **BELUM PASS** hingga rerun Docker menghasilkan bukti nyata.

## Paket verifikasi

- `tests/m122-atomic-bootstrap-contract.test.mjs`: **4 tes offline**, melindungi urutan runner, isolasi SQL, cakupan tes HTTP, dan semua gerbang rilis.
- `tests/m122-atomic-bootstrap-postgrest.test.mjs`: **5 tes runtime Docker HTTP** untuk satu RPC atomik, penolakan anon/tidak sah, pencabutan sesi, pencabutan grant, dan kontrol negatif REST/arsip.
- Runner Docker sekarang memasang M-121 dan M-122 **setelah M-113**, dan melakukan cleanup pada blok `finally` yang sudah ada. Jangan menjalankan fixture M-122 sendiri di database sekolah.

## Jalankan di Windows PowerShell

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD
node --test tests/m122-atomic-bootstrap-contract.test.mjs
npm run qa:offline
npm run build

# Membutuhkan Docker Desktop dengan Linux containers.
# Menggunakan jaringan disposable --internal dan cleanup otomatis.
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```

**Target sebelum dianggap lulus:** M-122 offline **4/4**, offline keseluruhan **191/191**, Vite build **PASS**, M-122 Docker PostgREST **5/5** dan seluruh fase M-077–M-113 sebelumnya PASS. **Verifikasi runtime pengguna pada 8 November 2026: PASS.** M-122 offline **4/4**, QA offline keseluruhan **191/191 PASS** (0 gagal, 0 skip), build Vite **PASS** (123 modul); PostgREST M-122 **5/5 PASS**. Tahapan Docker M-077–M-113 tetap PASS dan runner melaporkan cleanup container/jaringan setelah selesai. Pengujian tetap Docker disposable, bukan Supabase sekolah atau persetujuan Production. M-123 melanjutkan implementasi SQL baca guru/mapel berbasis M-116 secara terisolasi.

## Batas rilis

**Production tetap BLOCKED**. PR #3 tetap Draft, M-095 source writer `0/10` disetujui, gerbang arsip M-090 `0/14` disetujui. M-121 dan M-122 tidak membuat migrasi deployable, tidak mengaktifkan `JG_STAFF_MASTER_BOOTSTRAP_MODE`, `JG_STAFF_OIDC_MODE`, `JG_STAFF_MASTER_CUTOVER`, tidak memutakhirkan data sekolah atau mengganti desain PDF/Excel. Setelah lulus ini pun perlu cutover hak akses nyata dan pengujian E2E per peran sebelum Production.
