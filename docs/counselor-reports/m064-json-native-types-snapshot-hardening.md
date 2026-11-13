# M-064 — Ketatkan Tipe JSON Snapshot Draf (CI-only)

**27 Oktober 2026 · PR #3 tetap Draft.**

## Temuan

M-063 menutup celah field wajib yang hilang atau `NULL` dalam prototipe transaksi M-058. Namun beberapa pemeriksaan memakai operator `->>` yang mengubah nilai JSON menjadi **teks**. Akibatnya, nilai salah tipe seperti `"false"` (string) bisa terlihat sama dengan `false` (boolean), atau `"2"` (string) terlihat sama dengan `2` (angka). Untuk arsip immutable, validasi harus memeriksa **tipe dan nilai**, bukan representasi teksnya saja.

## Perubahan

- `tests/fixtures/m058-multisource-atomic-snapshot.sql`: membandingkan `reportType` sebagai **JSON string**, sementara `finalized`, `issuable`, dan `activityTruncated` wajib berupa **JSON boolean `false`**. Semua menggunakan perbandingan `IS DISTINCT FROM` yang aman terhadap NULL.
- Memastikan `journalEntryCount`, `profile.version`, `attitudes.version`, dan `counselor.version` ketika counselor ada merupakan **JSON number**, bukan string angka atau `null`. Field `counselor` tetap wajib ada, tetapi boleh bernilai JSON `null` jika laporan belum dikirim.
- `tests/m058-atomic-snapshot-smoke.sql`: menambah input salah tipe untuk tiga flag boolean, versi profil/sikap, jumlah kegiatan, tipe `reportType`, serta teks `"null"` yang menyamar sebagai status tanpa laporan. Semua harus mengembalikan `INVALID_SNAPSHOT`; semua tes SQL berada dalam transaksi **ROLLBACK**.
- `tests/m058-multisource-candidate-isolation.test.mjs`: guard statis tambahan yang mencegah pemeriksaan tipe asli diganti kembali ke perbandingan teks.

## Status verifikasi

**Pemeriksaan statis berhasil** terhadap tiga berkas GitHub hasil commit: tipe JSON, penanda regresi, `ROLLBACK`, isolasi fixture, dan parsing sintaks tes JavaScript sesuai ekspektasi. Namun **belum ada hasil PASS PostgreSQL/PostgREST**. GitHub Actions pada M-058–M-063 terus gagal dengan `runner_id=0`, `steps=[]`. Lingkungan eksekusi lokal yang tersedia dalam sesi ini juga tidak memiliki Docker atau PostgreSQL dan tidak dapat mengambil repository melalui internet.

Sebelum menggunakan prototipe untuk apa pun selain pengujian, jalankan SQL smoke dan seluruh tes integrasi dengan dua siswa fiktif **di PostgreSQL sementara**, lalu perbaiki kesalahan yang ditemukan. Jangan memakai Supabase sekolah untuk pengujian ini.

## Batas keputusan

Prototipe M-058 masih memakai kunci tabel global **khusus CI**; prototipe gate per siswa M-059/M-062 belum diadopsi seluruh penulis sehingga belum aman untuk sekolah. Belum ada integrasi otorisasi staf individual, audit atomik, hash server/database yang tepercaya, atau migrasi Production.

**Tidak ada merge `main`, deployment Production, perubahan Supabase staging/Production, penerbitan laporan orang tua, maupun desain ulang blanko PDF/Excel.** Laporan konselor berstatus `submitted` tetap otomatis masuk pratinjau internal laporan orang tua tanpa persetujuan Admin Akademik.
