# M-087 — Asal metadata snapshot tidak dijamin oleh hash database

**3 November 2026 · Jurnal Genius · hanya pengujian lokal.** PR #3 tetap Draft. M-086 belum memiliki hasil Docker dari pemilik repository pada tahap penyusunan ini, sehingga M-087 adalah pengujian lanjutan yang **belum dijalankan**, bukan pernyataan PASS.

## Temuan

`tests/fixtures/m058-multisource-atomic-snapshot.sql` mengunci dan membandingkan data inti siswa, profil, nilai sikap, laporan konselor, kegiatan jurnal, serta jumlah kehadiran. Tetapi pada bidang `warnings` dan `missing`, M-065 hanya memvalidasi tipe, jumlah elemen, dan ukuran teks. Tidak ada perhitungan ulang kedua bidang tersebut dari data sekolah.

M-086 menghitung SHA-256 dari `p_snapshot::text` di PostgreSQL, bukan menerima hash dari pemanggil. Ini memberi bukti hash terhadap **snapshot yang diterima**, tetapi tidak membuktikan setiap isi snapshot berasal dari sumber tepercaya. Menambahkan checksum database ke data yang sebagian masih ditentukan pemanggil **tidak memperbaiki provenance metadata**.

## Pengujian M-087

`tests/m087-snapshot-metadata-provenance-postgrest.test.mjs` menambah tiga pengujian HTTP yang menggunakan satu jaringan Docker internal PostgreSQL16 + PostgREST + Node24, setelah M-086 berhasil:

1. Ambil dua arsip April 2026 fiktif hasil M-086 dengan sumber data yang sama. Tambahkan dua kalimat metadata rekaan pada `warnings` dan `missing`, tanpa mengubah sumber data lain. Panggil `m086_archive_with_db_digest`. Dengan prototipe saat ini, permintaan diperkirakan **berhasil membuat arsip ketiga April**. Periksa hash barunya cocok dengan fungsi digest M-084 yang menghitung ulang JSONB secara independen. Keberhasilan tes ini adalah **bukti celah provenance**, bukan fitur aman.
2. Ganti `student.name` sehingga tidak sesuai dengan baris siswa database. RPC harus mengembalikan `STUDENT_CHANGED` tanpa menambah arsip. Ini membedakan field sumber yang benar-benar diverifikasi dari metadata bebas.
3. Coba `warnings` berisi objek bukan string, field root tambahan, dan pemanggil anonim. Semua harus ditolak, sehingga guard struktur/akses M-065 dan JWT tetap bekerja, tetapi tidak disalahartikan sebagai validasi asal data.

Runner `scripts/m077-local-postgrest-smoke.ps1` menjalankan M-087 **setelah** M-086, lalu memeriksa total **empat** arsip fiktif di database sementara: satu Februari M-079; dua April M-086 (satu hash database, satu hash palsu lewat RPC M-058); dan satu April dengan metadata tambahan M-087. Seluruh arsip dihapus bersama container saat pengujian selesai. Satu tes kontrak offline baru memastikan bahwa M-087 tetap hanya ada dalam pengujian, tidak mengubah API aktif atau migrasi sekolah, serta jaringan Docker tetap `--internal` tanpa port host atau volume persisten.

## Cara menguji di PowerShell

Pastikan checkout `feat/counselor-report-foundation` dan working tree bersih, dengan Docker Desktop memakai Linux containers:

    git status --short
    git pull --ff-only
    git rev-parse HEAD
    npm run qa:offline
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1

**Target baru, belum diverifikasi oleh eksekusi:** 35 tes offline dan 28 tes HTTP total (M-077 4, M-079 3, M-080 2, M-082 3, M-083 3, M-084 3, M-085 4, M-086 3, M-087 3). Pesan yang diharapkan:

    M-087 PASS: DB-hashed archive still accepts invented metadata; source tamper rejected.

Jika terjadi kegagalan pada M-086, **jangan menafsirkan M-087 sebagai gagal**: runner berhenti pada kegagalan pertama, dan M-086 belum memiliki bukti PASS. Perbaiki penyebab berdasarkan log dan ulangi pada satu SHA yang sama.

## Perbaikan Production yang belum dilakukan

Rancang pembentukan `warnings` dan `missing` secara tepercaya dari sumber sekolah dalam transaksi atomik, atau pisahkan metadata presentasi dari klaim integritas sumber. Jangan memperbolehkan pemanggil menentukan metadata yang dianggap sah hanya karena valid secara skema atau cocok dengan checksum.

Di luar ini, blocker utama tetap: M-058 memakai global SHARE TABLE locks; pemanggil `service_role` dapat menembus gate kooperatif dan memanggil M-058 secara langsung; canonicalization Node/PostgreSQL berbeda; otorisasi staf individual, cakupan siswa, audit dan penyimpanan arsip lengkap dalam satu transaksi belum dipastikan. **Jangan merge/deploy PR #3, jangan menyentuh Supabase sekolah, jangan mengubah desain laporan PDF/Excel atau mengaktifkan publikasi orang tua.** Laporan konselor `submitted` tetap otomatis masuk draf internal tanpa verifikasi wajib.
