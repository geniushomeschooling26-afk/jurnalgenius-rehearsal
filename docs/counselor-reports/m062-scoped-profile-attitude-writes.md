# M-062 — Prototipe Penyimpanan Profil dan Sikap dengan Kunci Per Siswa

**27 Oktober 2026 · branch `feat/counselor-report-foundation` · PR #3 DRAFT.**

## Keputusan dan batas utama

Tahap ini membuat **kandidat CI-only** yang mengintegrasikan penguncian per siswa M-059 dengan dua RPC akademik asli: `admin_save_student_academic_profile` untuk biodata dan `admin_save_monthly_attitudes` untuk enam nilai sikap. Fungsi akademik yang sudah ada tetap melakukan validasi setiap field, *compare-and-swap* (CAS) `expectedVersion`, INSERT ketika belum ada row, UPDATE ketika versi sesuai, dan penolakan konflik versi. M-062 tidak membuat ulang aturan penilaian.

**Tidak ada migrasi Supabase staging/Production, tidak ada endpoint aktif atau tombol sekolah yang mengimpor prototipe ini.** Perubahan tidak memodifikasi format PDF/Excel. Data dalam tes adalah dua siswa fiktif yang disiapkan pada PostgreSQL 16 sekali pakai.

## Implementasi

- `tests/fixtures/m062-gated-academic-writes.sql`: membuat `m062_save_academic_with_student_gate(student_id,kind,month,expected_version,data)` sebagai **SECURITY INVOKER**, `service_role` only. Memeriksa input, mengambil **M-059 per-student gate `FOR UPDATE` sebelum mengecek data**, memeriksa siswa aktif, lalu memanggil RPC biodata atau nilai sikap asli. Untuk profil `month` wajib null; untuk sikap bulan wajib tanggal pertama bulan.
- Saat RPC asli menolak data tidak valid atau `VERSION_CONFLICT`, pembungkus mengembalikan kode kesalahan saja, tidak menaikkan revisi gate, dan tidak mengembalikan nama wali, alamat atau rincian siswa.
- Saat CAS berhasil, nomor `m059_student_write_gates.revision` dinaikkan dalam **transaksi yang sama**. Jika operasi gagal setelah update data, PostgreSQL membatalkan transaksi. Kunci satu siswa tidak secara langsung memblokir gate siswa berbeda.
- Fungsi ini dipasang **hanya** dalam fixture CI. Tidak ada perubahan pada `server/api/_lib/adminAcademicData.js`, `server/api/admin/student-profiles/[id].js`, `server/api/admin/student-attitudes.js`, skema Supabase sekolah, maupun autentikasi aktif.

## Pengujian yang disiapkan

- `tests/m062-gated-academic-smoke.sql`: transaksi `ROLLBACK`. Memeriksa hak akses hanya service-role; CAS profil berhasil kemudian versi lama ditolak; CAS enam nilai sikap berhasil kemudian versi lama ditolak; nilai tidak sah, profil dengan bulan tidak sah, serta siswa nonaktif ditolak; revisi gate hanya bertambah untuk penyimpanan yang benar-benar berhasil; siswa B tetap independen.
- `tests/postgrest-m062-gated-academic.test.mjs`: PostgREST lokal sungguhan dengan JWT **sintetis service-role** pada runner sekali pakai. Dua belas request profil dengan `expectedVersion` sama harus menghasilkan satu sukses dan sebelas konflik; sembilan request nilai sikap satu sukses dan delapan konflik. Versi tabel serta revisi gate diperiksa setelah commit. Uji transaksi psql yang menahan gate siswa A: request untuk A harus menunggu, tetapi request B boleh selesai; lalu request A lanjut setelah COMMIT. Akses anonymous ditolak.
- `tests/m062-gated-writer-isolation.test.mjs`: tes berbasis berkas untuk memastikan alur CI ini tetap terpisah dari endpoint aktif, tidak menjadi syarat verifikasi konselor, dan tidak menggunakan `SECURITY DEFINER`.
- `.github/workflows/m062-scoped-academic.yml`: CI kecil terpisah dengan **PostgreSQL 16 service Docker lokal**, data fiktif dan server PostgREST container lokal, tanpa kunci atau alamat Supabase sekolah. Pengujian memerlukan runner `ubuntu-latest` dan tidak menggunakan database eksternal.

## Status verifikasi dan temuan infrastruktur

**CI M-062 BELUM PASS.** Pada commit pembuatan workflow `10345f60be2c6f885787590c243079bb69665f61`, run Actions `40467838018` berakhir `failure` tetapi job `academic-gate-isolated` menunjukkan `runner_name=""`, **`steps=[]`**. Job dalam workflow keamanan utama dan inventaris M-061 juga berakhir dengan runner kosong dan langkah nol. Dengan demikian, tidak ada pengujian PostgreSQL, SQL smoke atau PostgREST M-062 yang benar-benar berjalan; ini adalah hambatan penjadwalan runner, bukan putusan atas kebenaran SQL.

Setelah runner pulih, semua test harus dijalankan, diperbaiki bila gagal, dan lolos pada **SHA yang sama**. Siapkan bukti status kedua workflow utama serta hasil CI M-062 sebelum menganggap tahap terverifikasi. Jangan melakukan perubahan pembayaran untuk memulihkan runner tanpa persetujuan pemilik.

## Risiko sebelum penerapan nyata

1. **Belum ada otorisasi staf individual dan scope per siswa di dalam transaksi ini.** Pemanggil `service_role` dalam prototipe dapat memilih siswa arbitrer; fungsi ini **tidak boleh dipasang pada server sekolah**. Integrasi nanti wajib memvalidasi sesi staf individual, role dan izin siswa di DB dalam transaksi yang sama, plus audit append-only.
2. **Belum semua writer mematuhi gate.** Endpoint aktif untuk profil/sikap, jurnal lintas siswa, perubahan master guru/mapel, dan konselor tetap memakai jalur yang tidak terintegrasi. Protokol M-059/M-062 dapat dilewati sampai seluruh jalur penulis diselaraskan.
3. Untuk jurnal bersama, penguncian harus menangani **gabungan anggota siswa lama dan baru**, perpindahan bulan, guru dan mapel bersama, urutan akuisisi lock deterministik dan batas timeout.
4. Revisi gate tidak mencakup durabilitas idempotensi permintaan, audit aktual atau hash snapshot yang dihitung tepercaya di DB. Belum ada jaminan snapshot seluruh sumber atomik.
5. **Alur laporan konselor tidak berubah:** laporan `submitted` otomatis masuk **pratinjau internal** laporan orang tua tanpa verifikasi Admin Akademik. Arsip PDF/Excel tetap DRAF INTERNAL dan blanko awal tidak diubah.

**Larangan tetap:** tidak merge PR #3 ke main, tidak men-deploy Production, tidak menulis/memigrasi Supabase staging/Production, tidak mengaktifkan staf individual atau koreksi konselor, dan tidak menerbitkan laporan orang tua.
