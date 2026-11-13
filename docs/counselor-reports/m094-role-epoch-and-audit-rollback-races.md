# M-094 — Balapan perubahan peran, auth_epoch, dan rollback audit

**3 November 2026 · eksperimen CI-only di PostgreSQL Docker · hasil pertama 2/3 HTTP PASS; patch koreksi belum diuji ulang.** Tidak ada migrasi ke Supabase sekolah, aktivasi login staf, maupun perubahan laporan PDF/Excel. PR #3 tetap Draft dan belum boleh di-merge.

## Bukti dasar yang sudah terverifikasi

Pengguna memberikan log **42/42 pengujian HTTP PostgREST PASS** pada SHA `9ad62c63019ca056984d328248c88d59fd77ca19`, termasuk M-093 3/3. Dua pengujian M-093 membuktikan bahwa pencabutan sesi dengan `UPDATE` dan pencabutan izin siswa dengan `DELETE` menunggu transaksi arsip yang telah mengambil `FOR SHARE`, lalu permintaan baru ditolak. Tidak ada keluaran `npm run qa:offline` pada pesan terakhir tersebut. Bukti offline terakhir yang diberikan adalah M-092 **50/50 PASS**, sehingga **jangan mengklaim target 53/53 M-093 sudah dijalankan**.

## Eksperimen tambahan M-094

M-047 telah memiliki trigger `m047_staff_authorization_epoch`: perubahan `role` atau `active` menaikkan `m047_auth_epoch` secara monoton. Ini melindungi dari risiko bahwa staf diturunkan menjadi auditor lalu diangkat kembali menjadi admin: sesi yang diterbitkan sebelum perubahan tidak boleh menjadi aktif hanya karena nama peran kembali sama.

Setelah M-093 menghapus izin Admin A terhadap siswa A, fixture `tests/fixtures/m094-staff-role-epoch-race.sql` **hanya memulihkan izin manage fiktif tersebut** dan menerbitkan sesi E baru untuk Admin A. Fixture membuat dua RPC layanan `service_role` khusus test: `m094_set_test_staff_role` (`SECURITY INVOKER`, mengganti role salah satu staf sintetis saja) dan `m094_test_admin_epoch` (pembaca status peran dan epoch). Perubahan role diproses oleh trigger M-047 yang sudah ada; tidak ada jalur otorisasi Production baru.

`tests/m094-role-epoch-revocation-postgrest.test.mjs` menambah tiga tes HTTP:

1. **Penurunan peran bersamaan dengan arsip.** Sesi E telah mengunci baris sesi, staf dan izin siswa. RPC M-093 menahan transaksi empat detik sebelum menyimpan arsip fiktif Februari 2027 dan auditnya. Pada saat yang sama Admin A diturunkan menjadi `academic_auditor`. Perubahan peran harus tertahan hingga arsip dan audit selesai. Setelahnya sesi E ditolak; setelah peran dikembalikan menjadi `academic_admin`, `auth_epoch` sudah naik dua kali dan sesi lama **tetap** ditolak, tidak boleh muncul kembali. Baru kemudian diterbitkan sesi F berdasarkan epoch terbaru.
2. **Benturan audit saat pencabutan sesi sedang menunggu.** Tes pertama pada commit `741c56b` berakhir **2 PASS / 1 FAIL**: snapshot September 2026 disalin dari Juli padahal sumber fiktif September sudah memuat laporan konselor terverifikasi. Database dengan benar mengembalikan `COUNSELOR_CHANGED`, bukan kegagalan audit. Patch menguji September sebagai **kontrol negatif sumber** (harus `COUNSELOR_CHANGED` dan tidak membuat arsip/audit), kemudian memakai **Desember 2026** yang tidak memiliki konselor atau jurnal pada fixture untuk percobaan benturan audit. Dengan sesi F, fungsi M-093 menahan kunci saat mengarsipkan Desember. Permintaan pencabutan sesi F tidak boleh selesai selama kunci masih dipegang. Penyimpanan memakai `request_id` Juli yang sudah ada; insert audit harus gagal karena konflik unik sehingga transaksi **me-rollback arsip Desember**. Setelah kunci dilepas, pencabutan sesi berhasil, sesi F tidak dapat digunakan lagi, dan audit Juli tetap hanya satu.
3. **Batas akses helper.** Role `superuser` bukan nilai yang diizinkan dan ditolak sebagai `INVALID_ROLE`; pengguna anonim tidak boleh mengganti peran fiktif melalui RPC.

M-094 dieksekusi **setelah** M-093 karena skenario M-093 menghapus grant fiktif dan mencabut sesi sebelumnya. Dengan demikian seluruh hasil uji lama tetap valid. Jumlah akhir arsip sementara harus **13**: 12 dari M-093 dan tepat satu Februari 2027 dari M-094. Arsip September (snapshot tidak sesuai sumber), Desember (gagal audit), dan Maret 2027 (sesi lama ditolak) tidak boleh tersimpan.

Tiga tes source-only pada `tests/m094-role-epoch-contract.test.mjs` menjaga pemakaian trigger M-047, pengembalian peran dengan epoch monoton, **keberadaan konselor September dan ketiadaan data sumber Desember**, rollback serta penolakan anonim, urutan eksekusi, jumlah arsip, dan pembatasan jaringan Docker. Patch terbaru belum diuji ulang pada PostgreSQL; pemeriksaan kode tidak membuktikan hasil SQL.

## Perintah Windows PowerShell

Dari working tree bersih pada branch `feat/counselor-report-foundation` dan Docker Desktop Linux engine aktif:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target pengujian baru, belum terbukti PASS:** 56/56 Node offline (53 sebelumnya + 3 M-094), 45/45 HTTP PostgREST (42 terverifikasi melalui M-093 + 3 M-094). Pesan penutup yang diharapkan:

    M-094 PASS: role downgrade waits; epoch prevents session resurrection; failed audit rollback precedes revocation.

## Hal yang masih belum layak Production

Seluruh tes ini tetap menggunakan identitas sintetis, session digest fiktif dalam body HTTP dan `SECURITY DEFINER` yang dimiliki postgres dalam container uji. Fungsi aktif sekolah tidak menggunakan sesi staf individual ini; jalur penguncian sumber M-058 masih memakai global SHARE table locks yang tidak layak skala sekolah. Akses `service_role` ke penulis sumber dapat melewati koordinasi, dan digest kanonik Node tidak identik dengan serialisasi PostgreSQL.

Uji ini juga belum menguji pencabutan tepat pada batas kedaluwarsa sesi, penjadwalan penulis sumber lengkap, canonicalisasi, pemilik fungsi minimal, semua kebijakan RLS, atau retry di bawah deadlock. **Keempat belas release gate M-090 tetap false.** Tidak ada perubahan pada verifikasi konselor: `submitted` otomatis masuk DRAF INTERNAL orang tua, tanpa kewajiban verifikasi akademik dan tanpa menerbitkan laporan final.
