# M-123 — Pembacaan master guru/mapel atomik (M-116 RPC, Docker-only)

**8 November 2026 — M-123 TERUJI PASS di lingkungan Docker disposable.** Pemilik menjalankan seluruh paket dari commit implementasi `7f716aeea83bc85a9a7a01c22e171aaabeaaa853`: M-123 offline **4/4 PASS**, QA offline **195/195 PASS** (0 fail, 0 skip), Vite build **PASS** (123 modul), M-123 PostgREST **5/5 PASS**, regresi M-122 **5/5 PASS**; seluruh tahap Docker sebelumnya PASS dan runner melakukan cleanup. Ini **bukan** persetujuan Production/staging.

## Celah yang ditutup M-123

Handler Preview M-116 sudah menggunakan satu `POST rpc/m116_master_list_for_staff({p_session_digest,p_resource})`, bukan query tabel terpisah, tetapi fungsi SQL belum dibuktikan di PostgREST. M-123 membuat implementasi **hanya di fixture Docker**:

- `tests/fixtures/m123-staff-master-scoped-list.sql`: fungsi `m108_master_private.m116_master_list_for_staff` milik `m108_master_owner` (NOLOGIN, NOSUPERUSER, NOBYPASSRLS). Fungsi itu memanggil M-121 **dalam transaksi yang sama** untuk memverifikasi sesi individual yang masih berlaku, `auth_epoch`, role admin dan kedua global grant; menahan `FOR SHARE` atas staf, sesi, grant dan epoch sampai source SELECT selesai.
- Public `rpc/m116_master_list_for_staff` adalah wrapper `SECURITY INVOKER` (bukan definer postgres). Hanya `service_role` boleh memanggilnya. Anon/authenticated serta akses langsung ke tabel sesi ditolak.
- Hasil SQL sesuai kontrak M-116: `{success:true,resource,staffRole,actorId,masterEpoch,records}` dengan record persis `{id,code,name,isActive,createdAt,updatedAt}`. Daftar diurutkan stabil, maksimal 5000. Request resource atau digest tidak sah mengembalikan `null` (HTTP handler fail-closed).
- Kode huruf besar **hanya pada data fixture lama** (termasuk `M010-*` dan `M111-LEGACY-*`) dinormalkan menjadi lowercase **setelah** M-111/M-113 selesai, karena M-116 memang menolak data tidak kanonis. Uniqueness indeks casefold M-111 tetap berlaku. Jika masih ada slug/nama tidak kanonis, SQL menolak daftar utuh, tidak menampilkan daftar parsial. **Migrasi/rekonsiliasi data asli sekolah belum dilakukan dan tetap blocker.**
- Sumber sekolah, API aktif, UI lama, desain PDF/Excel, dan approval counselor submitted tidak diubah.

## Bukti yang ditambahkan

`tests/m123-staff-master-list-postgrest.test.mjs`: **5 tes Docker HTTP** menggunakan handler M-116 yang asli dan database PostgREST sungguhan: daftar guru, daftar mapel, penolakan anon/sesi lama/resource salah/host palsu, master writer menunggu pembacaan yang menahan epoch, lalu memastikan audit writer dan 13 arsip sintetis tetap konsisten tanpa membuka direct REST DML.

`tests/m123-staff-master-list-contract.test.mjs`: **4 tes offline** untuk kesesuaian RPC, least-privilege, normalisasi fixture yang tetap terbatas, urutan Docker, dan gerbang release.

Runner `scripts/m077-local-postgrest-smoke.ps1` kini menjalankan M-123 **setelah SQL M-121 berhasil dipasang, sebelum M-122 mencabut sesi/subject grant**. Tujuannya melindungi regresi M-122 dan menghindari pemulihan hak akses secara diam-diam.

## Verifikasi Windows PowerShell

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD
node --test tests/m123-staff-master-list-contract.test.mjs
npm run qa:offline
npm run build

# Docker Desktop Linux engine, isolasi internal + cleanup otomatis:
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```

**Hasil teramati pada commit tersebut:** M-123 offline **4/4 PASS**, total offline **195/195 PASS**, build **PASS (123 modul)**, M-123 Docker **5/5 PASS**, regresi M-122 Docker **5/5 PASS**, tahap sebelumnya **PASS**. Docker menjalankan SQL M-123 (`UPDATE 3` kode guru dan `UPDATE 2` kode mapel sintetis), lalu menguji satu RPC master GET yang asli, pemisahan teacher/subject, penolakan sesi/anon dan locking epoch terhadap writer. Log berakhir dengan `Verified repository commit: 7f716aeea83bc85a9a7a01c22e171aaabeaaa853` dan `M-077 cleanup: temporary containers and network removed or reported.`

**Production tetap BLOCKED.** PR #3 tetap Draft. M-095 10 jalur penulisan masih **0/10 disetujui**, M-090 14 gerbang arsip masih **0/14**. SQL M-123 **bukan migrasi Production/Preview**, tidak boleh ditempelkan ke Supabase sekolah; mode staf dan OIDC tidak diaktifkan. Review akses peran dan penulisan sumber lain, migrasi data legacy, staging E2E, rencana rollback dan persetujuan go-live masih dibutuhkan.
