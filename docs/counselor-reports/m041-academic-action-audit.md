# M-041 — Telemetri aktivitas akademik dan batas identitas admin

**Tanggal:** 26 Oktober 2026 · **Cakupan:** PR #3 DRAFT, branch `feat/counselor-report-foundation`. **Status:** PASS tes otomatis; belum layak disebut audit staf individual atau bukti audit tahan manipulasi.

## Kondisi yang ditemukan

Sebelumnya, `logRequestError()` melaporkan kegagalan teknis, tetapi tidak ada format konsisten untuk tindakan akademik yang berhasil. M-040 memberi tiap login admin token berbeda, namun **satu password admin dan satu password akademik masih dapat digunakan bersama sejumlah staf**. Karena itu token hanya melacak satu sesi login, bukan nama pemilik sahnya.

## Penerapan M-041

- Helper baru `server/api/_lib/academicActionAudit.js` membuat event dengan skema `jg.academic-action.v1`: `timestamp`, `action`, `outcome`, `loginRef`, dan `requestId`. `loginRef` merupakan **HMAC-SHA256 terpotong 96-bit** atas token login admin yang telah divalidasi dengan secret akademik server, sehingga **bukan cookie/token asli** dan berubah setiap login admin baru.
- Hanya tindakan yang diizinkan: `draft_snapshot_create`, `draft_export`, `counselor_review`, `academic_profile_save`, `academic_attitudes_save`. Outcomes di-allowlist; `format` dibatasi `pdf/xlsx`, `decision` dibatasi `verify/request_revision`. Properti lain **tidak pernah diteruskan**.
- Kelima jalur yang dicakup:
  1. `POST /api/admin/report-draft-archives` — membuat atau menggunakan ulang snapshot draf.
  2. `GET /api/admin/report-draft-archives/:id/export` — hanya ekspor PDF/XLSX draf sukses.
  3. `POST /api/admin/counselor-reports/:id/review` — verifikasi atau permintaan revisi yang berhasil.
  4. `PUT /api/admin/student-profiles/:id` — penyimpanan biodata yang berhasil.
  5. `PUT /api/admin/student-attitudes` — penyimpanan penilaian sikap yang berhasil.
- Event dibuat **hanya setelah kedua cookie otorisasi valid**. Read biasa, percobaan tanpa otorisasi, dan perubahan yang ditolak tidak menghasilkan log **keberhasilan**.
- Tidak ada field nama anak, NIS, ID siswa, alamat wali, catatan konselor, materi, nilai individu, file, body HTTP, header Cookie, password atau raw token dalam event. `requestId` untuk korelasi teknis telah dibatasi formatnya.

## Bukti verifikasi

- `tests/academic-action-audit.test.mjs` membuktikan `loginRef` stabil di satu login, berbeda antarlogin, tidak berisi cookie atau data privat; validasi allowlist; tepat satu baris terstruktur untuk `logAcademicAction`; dan integrasi handler synthetic nyata untuk penyimpanan biodata, sikap dan keputusan konselor.
- Pada skenario handler, GET, conflict 409, dan 401 tidak menghasilkan event sukses. Tes source contract memastikan pembuatan snapshot/ekspor juga diinstrumentasikan.
- Tes diikutsertakan di `.github/workflows/counselor-security.yml` tanpa mengubah job regresi lama, PostgreSQL/PostgREST, format blanko, atau build.
- [GitHub Actions M-041 — kedua job PASS](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/40268220221).

## Batasan audit dan rencana pengesahan

**Log operasional `console.info` bukan audit trail permanen.** Retensi, perlindungan dari modifikasi, delivery guarantee, penghapusan, akses auditor, dan rekonsiliasi kegagalan penulisan log belum disepakati. Penanda sesi hanya membedakan login, tidak dapat menyatakan bahwa staf bernama tertentu melakukan tindakan. Untuk menerbitkan laporan resmi masih diperlukan:

- **Identitas staf individual** (akun per orang, bukan hanya password bersama), pengaturan wewenang, dan pemisahan tugas verifikator/penerbit.
- **Audit store server-side append-only yang durable**, dengan pola atomic/outbox untuk menghindari aktivitas sukses tanpa jejak dan dengan kebijakan retensi/pemeriksaan.
- Prosedur persetujuan pengelola akademik, penandatanganan, dan publikasi; QA browser dengan data fiktif dan uji Print Preview Excel desktop untuk laporan panjang.

## QA Preview manual (belum dieksekusi)

Di browser staging menggunakan data fiktif: login admin + akademik, ubah satu biodata dummy, simpan sikap dummy, verifikasi laporan konselor dummy yang telah diajukan, dan unduh arsip draf dummy. Audit log (oleh operator dengan akses log yang sah) harus memiliki event dan `loginRef` sama selama satu login, berbeda pada login admin baru, tanpa properti pribadi. Jangan mengirim log mentah, password, atau cookie ke PR publik.

**Tidak ada migration/SQL, penulisan staging, merge ke main, deploy Production, atau penerbitan kepada orang tua.** File blanko PDF/Excel dan desain awal tetap.
