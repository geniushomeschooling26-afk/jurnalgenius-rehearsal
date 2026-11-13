# M-092 — Pembuktian PostgreSQL: sesi staf, izin siswa, arsip dan audit

**3 November 2026 · Jurnal Genius · CI-ONLY · patch terhadap kegagalan nyata, belum diuji ulang di Docker.**

Pemilik mengirim hasil terbaru: `npm run qa:offline` **50/50 PASS** dan rangkaian HTTP M-077–M-089 **35/35 PASS** pada commit `a5be7fc`. Fixture M-092 berhasil dipasang, tetapi **HTTP M-092 menghasilkan 1 PASS dan 3 FAIL**. Setelah audit temuan, patch M-092 belum diuji ulang. Hasil ini belum membuktikan otorisasi arsip individual dan audit aktor yang atomik.

## Tujuan dan lingkup

M-092 menambahkan percobaan pertama yang **menghubungkan ulang fixture yang sudah ada**, bukan mendesain sesi/login baru dari nol. Semua operasi berjalan dalam container PostgreSQL16 dan PostgREST Docker bridge internal. Tidak ada pemanggilan Supabase sekolah, data siswa nyata, akun staf nyata, UI baru, atau pengaktifan autentikasi staf individual.

Fixture sebelumnya, dipasang *setelah M-089* untuk tidak mengganggu tes terdahulu:

- `m042-staff-audit-prototype.sql`: identitas staf fiktif dan audit `academic_action_events` yang append-only.
- `m047-staff-sessions.sql`: sesi dengan digest 64 karakter, peran, `auth_epoch`, masa berlaku dan pencabutan.
- `m049-scoped-object-atomic-audit.sql`: izin `manage/read` yang dikaitkan ke UUID siswa, termasuk konsep audit dalam transaksi. Fixture ini **sudah membuat admin A dengan izin manage siswa A**, auditor dengan izin read siswa B, serta **dua arsip Agustus fiktif**. M-092 hanya menambahkan izin read auditor untuk siswa A dan tidak mengulangi izin yang sudah ada.
- `m092-staff-scoped-archive-audit.sql`: staf admin A dengan izin `manage` pada siswa A, serta staf auditor dengan izin `read`. Dua digest sesi fiktif `a` dan `b` yang berulang 64 kali hanya untuk uji.

## Fungsi dan kunci yang dibuktikan

RPC `m092_archive_with_staff_scope(p_session_digest,p_student_id,p_month,p_snapshot,p_request_id)` memakai `SECURITY DEFINER` milik postgres **khusus container tes**, dan hanya dapat dipanggil `service_role`.

Dalam **satu transaksi PostgreSQL**, fungsi:

1. Menolak digest sesi, identitas siswa atau ID permintaan dengan format tidak sah.
2. Memverifikasi digest sesi masih aktif dan belum dicabut, peran staf `academic_admin` aktif, `auth_epoch` masih cocok, serta baris izin `manage` terhadap siswa yang tepat.
3. Menahan kunci `FOR SHARE OF t,s,g` pada sesi, identitas staf dan izin siswa untuk mengoordinasikan perubahan peran, logout dan pencabutan izin selama transaksi berlangsung.
4. Memanggil batas arsip M-089 yang sudah terbukti menolak metadata buatan dan menggunakan digest PostgreSQL, tetapi masih bergantung pada **M-058 global SHARE locks**.
5. Menambahkan event `draft_snapshot_create` ke audit M-042 dengan `actor_id` dari sesi DB, `request_id` unik dan `target_id` arsip hasil transaksi. M-058 mengembalikan status arsip `created/reused`, tetapi constraint audit M-042 menerima `success/reused`; patch **hanya memetakan audit `created` menjadi `success`** dan tetap mempertahankan status respons arsip. Jika audit gagal, transaksi dan arsip baru harus sama-sama rollback.

RPC baca uji `m092_test_audit_count` digunakan untuk pemeriksaan audit tanpa membuka skema audit secara langsung di PostgREST.

## Empat pengujian HTTP baru

`tests/m092-staff-scoped-archive-postgrest.test.mjs` memeriksa:

1. Admin dengan scope siswa A dapat membuat satu arsip Juli fiktif dan memakai ulang arsip yang sama dengan `request_id` baru. Tepat dua event audit tercatat, satu per permintaan.
2. Auditor yang hanya punya akses baca, admin yang meminta siswa B di luar scope, dan digest sesi tidak dikenal ditolak tanpa event audit baru.
3. Snapshot Juli dipakai untuk Oktober sebagai **kontrol negatif**; Oktober memiliki laporan konselor terverifikasi dan jurnal sehingga respons `COUNSELOR_CHANGED` harus menolak snapshot usang sebelum audit. Lalu permintaan dengan `request_id` audit yang sama untuk **Desember**, bulan tanpa laporan konselor dan jurnal pada fixture, harus mencapai benturan audit unik sesudah proses penyimpanan; **arsip Desember harus rollback**, sedangkan arsip Juli, dua arsip Agustus dan audit pertama tetap utuh.
4. Setelah sesi admin dicabut, permintaan September ditolak; anonim juga tidak dapat mengakses RPC.

Runner `scripts/m077-local-postgrest-smoke.ps1` menambah fixture/test ini **setelah M-089**. Total akhir yang diharapkan adalah **10 arsip fiktif**: tujuh dari suite sebelumnya, dua arsip Agustus yang sudah dibuat M-049, dan satu arsip Juli M-092. Oktober tetap kosong karena penolakan sumber, dan Desember tetap kosong karena rollback audit. Docker tetap `--internal`, tanpa port host/volume persisten, dan resource dibersihkan dalam `finally`.

Tiga tes offline di `tests/m092-staff-scoped-archive-contract.test.mjs` memeriksa sumber SQL, urutan tahap izin/arsip/audit, rollback serta akses anonim, dan isolasi runner.

## Cara menjalankan

Dari working tree bersih pada branch `feat/counselor-report-foundation` di Windows PowerShell:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target baru — bukan bukti PASS:** 50/50 QA offline (47 lama + 3 baru) dan 39/39 HTTP (35 lama + 4 baru). Pesan terakhir jika sukses:

    M-092 PASS: scoped staff archived July, denied other actors, rolled back failed December audit.

## Batas keamanan yang tidak boleh disamarkan

Patch M-092 **belum diuji ulang** pada PostgreSQL pemilik setelah hasil 1 PASS/3 FAIL di commit `a5be7fc`. Walau kemudian PASS, itu masih belum menegakkan proses login staf sekolah yang sesungguhnya: `p_session_digest` diberikan langsung di payload **uji**, bukan diturunkan di server dari cookie sesi terverifikasi. `SECURITY DEFINER` milik postgres superuser **tidak boleh ditiru di Production**, dan `service_role` masih memiliki hak tulis sumber yang mungkin melewati protokol.

Selain itu, M-058 masih menggunakan global SHARE table locks, belum semua penulis sumber terkoordinasi, hash `jsonb::text` tidak sama dengan hash kanonik Node, asal snapshot belum sepenuhnya terjamin, serta uji benturan izin yang *benar-benar konkuren* dan revokasi tepat di tengah transaksi perlu tahap lanjutan. Manifest M-090 tetap menandai **14 release gate = false**.

**PR #3 tetap Draft; tidak boleh merge atau deploy.** Tidak mengubah database Supabase sekolah, endpoint autentikasi aktif, desain PDF/Excel yang sudah disetujui, atau kebijakan bahwa konselor `submitted` masuk DRAF INTERNAL orang tua tanpa verifikasi wajib.
