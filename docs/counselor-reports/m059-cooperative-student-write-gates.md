# M-059 — Prototipe Penguncian Per Siswa (Kooperatif, CI Only)

**27 Oktober 2026 — Branch `feat/counselor-report-foundation`; PR #3 tetap Draft.**

## Tujuan

M-058 membuktikan rancangan satu transaksi untuk biodata, profil, nilai sikap, jurnal KBM, kehadiran dan laporan konselor. Prototipe itu mengunci **semua tabel sekolah** sehingga aman sebagai contoh eksperimen tetapi berisiko menghambat guru/siswa lain bila digunakan di Production.

M-059 mulai memisahkan transaksi berdasarkan siswa, **tanpa mengaktifkannya pada endpoint riil**.

## Implementasi

- `tests/fixtures/m059-student-write-gates.sql`: tabel `m059_student_write_gates(student_id,revision,updated_at)` dengan RLS aktif dan hanya grant untuk `service_role` pada database CI. Tidak membuat migration Supabase apa pun.
- Fungsi `m059_take_student_gate(student_id)` memasukkan kunci siswa bila belum ada, lalu `SELECT ... FOR UPDATE` **pada satu baris siswa tersebut** sampai commit. Ia tidak mengunci siswa lain atau seluruh tabel sumber.
- Fungsi `m059_cooperative_write(...)` hanya meniru penulisan **nama siswa** atau **nilai sikap** menggunakan kunci yang sama, kemudian menaikkan nomor revisi. Fungsi ini dibuat khusus siswa fiktif dan **tidak terhubung ke endpoint**. Tujuannya membuktikan protokol serialisasi, bukan mengubah cara kerja sekolah sekarang.
- `tests/m059-student-gate-smoke.sql`: pemeriksaan RLS, privilege per role, inisialisasi per siswa, pencatatan revisi secara independen. Mutasi dibatalkan dengan `ROLLBACK`.
- `tests/postgrest-m059-student-gates.test.mjs`: satu transaksi psql menahan kunci siswa A, permintaan HTTP untuk A harus menunggu; permintaan untuk B harus tetap berhasil. Sesudah kunci A dilepas, permintaan A dapat selesai. Tes anonim membuktikan RPC dan tabel kunci tidak dapat diakses browser.
- Seluruh tes terintegrasi ke `.github/workflows/counselor-security.yml`, **menunggu ketersediaan runner**.

## Batas yang belum dipenuhi

**Penguncian kooperatif hanya bekerja jika setiap penulis data mematuhi protokol.** Endpoint aktif profil, nilai sikap, jurnal, penugasan siswa, nama guru/mapel, konselor dan batch import belum menggunakan `m059_take_student_gate`. Salah satu jalur yang menulis langsung akan **melewati kunci**. Karena itu, jangan menganggap M-059 sudah menyelesaikan masalah concurrent snapshot atau phantom insert.

Khusus data KBM yang terkait banyak siswa, sebuah edit jurnal harus mengunci **seluruh siswa yang terdampak secara berurutan**, dengan pengamanan penyisipan siswa baru dan transaksi lintas siswa yang menghindari deadlock. Demikian pula nama guru/mapel yang dipakai banyak jurnal memerlukan perencanaan revisi global atau seluruh siswa terkait. Untuk snapshot yang benar-benar atomik perlu integrasi pembacaan semua sumber dan penyimpanan arsip dalam protokol satu transaksi tanpa mengunci tabel global; belum dibuat pada M-059.

Sebelum Production: review auth individual serta izin siswa, audit append-only penulis dan pembaca, integritas hash di server/database, safe timeout/retry, SLA guru, pengujian beban dan QA peramban. M-058 juga belum lulus CI karena runner GitHub Actions gagal dialokasikan.

## Kendala verifikasi GitHub Actions

Berbagai commit M-058, termasuk rerun eksplisit, membuat job yang langsung selesai **failure dengan nol langkah dan tanpa nama runner**. Itu belum memberikan hasil pengujian kode. Salah satu kemungkinan yang harus diperiksa pemilik repository adalah batas pemakaian/penagihan GitHub Actions pada akun pemilik; **bukan fakta penyebab yang sudah dikonfirmasi**. Periksa di GitHub → Settings → Billing and licensing → Actions / Spending limits, kemudian rincian pesan anotasi workflow atau GitHub Support bila masalah berlanjut. Tidak perlu mengganti workflow CI ke runner Production atau mengaktifkan biaya apa pun tanpa persetujuan pemilik.

**Tidak dilakukan:** merge ke `main`, perubahan database sekolah/staging/Production, migrasi Supabase, aktivasi login staf individual, aktivasi koreksi laporan, penerbitan kepada orang tua, atau perubahan desain blanko PDF/Excel asli.

Keputusan M-053 tetap berlaku: laporan konselor otomatis masuk pratinjau internal setelah status `submitted` tanpa verifikasi Admin Akademik.

## Lanjutan verifikasi infrastruktur

- GitHub Actions terbaru tetap gagal tanpa runner, dengan `steps=[]` pada kedua job. Karena tidak ada satu pun langkah, M-058/M-059 **belum PASS**. Penyebab penjadwalan runner masih perlu diperiksa di anotasi Actions dan pengaturan akun GitHub; jangan menganggap billing sebagai penyebab pasti.
- Pemeriksaan status commit menunjukkan check Vercel mengarah ke `?upgradeToPro=build-rate-limit`. Ini indikasi batas frekuensi build Vercel, **terpisah** dari kegagalan job Actions. Tidak ada langganan, biaya, atau deploy Production yang diubah.
- Uji `tests/postgrest-m059-student-gates.test.mjs` kini menyertakan *negative control*: operasi langsung `PATCH /students` yang tidak mematuhi gate dapat melewati gate siswa yang terkunci. Ini sengaja mendemonstrasikan risiko jika jalur penulis sekolah belum diintegrasikan; belum dieksekusi karena runner tidak tersedia.
- Setelah runner pulih, wajib verifikasi SHA terbaru dan kedua job benar-benar menjalankan langkah, lalu jalankan SQL smoke, konflik PostgREST, batas akses, dan regresi blanko sebelum mempertimbangkan integrasi lebih jauh.
