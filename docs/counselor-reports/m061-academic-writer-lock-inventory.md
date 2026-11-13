# M-061 — Inventaris Jalur Penulis Akademik dan Rencana Penguncian Per Siswa

**27 Oktober 2026.** Branch `feat/counselor-report-foundation`; PR #3 harus **Draft**. Tahap ini **inventaris + pengaman regresi**, bukan aktivasi autentikasi staf, migrasi SQL atau protokol penguncian baru.

## Hasil audit permukaan penulisan

Semua jalur yang terlihat di bawah adalah kandidat yang **belum mematuhi** protokol M-059 untuk data rapor. Jalur lama tidak boleh dianggap aman hanya karena prototipe kunci siswa sudah ada.

| Prioritas | Data terdampak | API/aplikasi aktif | SQL atau operasi aktual | Lingkup kunci yang diperlukan |
|---|---|---|---|---|
| P0 | Master siswa | `adminStudents.js` melalui POST/PATCH/status Admin | REST `students`, termasuk edit identitas dan status | Siswa terkait; pembuatan siswa baru perlu koordinasi ID/identitas |
| P0 | Biodata/wali | `adminAcademicData.js` melalui PUT profil Admin Akademik | RPC `admin_save_student_academic_profile`, INSERT atau UPDATE versi | Siswa terkait, termasuk bila profil belum ada |
| P0 | Nilai sikap | `adminAcademicData.js` melalui PUT nilai sikap | RPC `admin_save_monthly_attitudes`, INSERT atau UPDATE versi | Siswa + bulan; absennya row bukan alasan mengabaikan gate |
| P0 | Jurnal baru + kehadiran | `server/api/journals.js` POST create | `create_journal_from_payload`, INSERT `journals` dan `journal_students` | **Seluruh siswa yang disertakan**, urutan UUID deterministik; bulan sesuai tanggal |
| P0 | Revisi jurnal lama | `server/api/journals.js` POST update | `update_journal_from_payload`: UPDATE parent, **DELETE semua student child**, INSERT daftar baru | **Gabungan siswa lama dan baru**, bulan tanggal jurnal lama dan baru, termasuk siswa yang dikeluarkan |
| P0 | Laporan konselor | `counselorReports.js` via create/edit/submit | RPC `counselor_write_report`, INSERT/UPDATE status dan versi | Siswa + bulan; `submitted` langsung ikut pratinjau baru tanpa verifikasi admin |
| P0 | API review konselor historis | `adminCounselorReports.js` via POST review | RPC `admin_review_counselor_report` masih callable | Siswa + bulan, walaupun tombol verifikasi sudah dihapus dari UI; jangan reaktivasi approval wajib |
| P1 | Nama/status guru | `adminTeachers.js` POST/PATCH/status | REST `teachers` | **Fan-out lintas siswa dan bulan**: nama guru dibaca dari join pada setiap KBM; satu gate siswa tidak cukup |
| P1 | Nama/status mapel | `adminSubjects.js` POST/PATCH/status | REST `subjects` | **Fan-out lintas siswa dan bulan** dari join jurnal ke mapel |
| P0 | Penyimpanan arsip internal | `studentReportDraftArchives.js` | INSERT snapshot immutable melalui PostgREST | Pembaca harus mengunci sumber untuk siswa/bulan hingga INSERT commit; M-057 hanya double-read |

Catatan: `journalSheetMirror.js` menangani metadata sinkronisasi Google Sheet; bukan penulis nilai KBM pada kode yang diperiksa. Bila kelak mengubah materi/tanggal/anggota, jalur ini wajib dipromosikan ke daftar penulis sumber.

## Masalah yang ditemukan

1. **Jurnal lintas siswa.** Prosedur revisi jurnal menghapus semua baris `journal_students`, lalu menginsert ulang. Mengunci hanya daftar siswa *baru* tidak melindungi siswa yang keluar dari jurnal; mengunci hanya siswa lama tidak melindungi siswa baru. Selain itu tanggal jurnal dapat bergeser dari satu bulan ke bulan lain. Untuk menghindari deadlock, daftar kunci siswa terdampak harus dinormalisasi, diurutkan, dan ditahan **sebelum** baris jurnal/kehadiran diganti.
2. **Nama guru dan mapel adalah sumber bersama.** Snapshots menampilkan `teachers.name` dan `subjects.name` melalui join, bukan label yang dibekukan saat jurnal dicatat. Mengubah nama dapat membuat ratusan laporan berbeda sekaligus. Pilihan desain: revisi/global epoch dengan validasi atomik, materialisasi label per jurnal dengan migrasi yang disepakati, atau penguncian semua siswa terdampak dengan urutan terjamin. Jangan mengimplementasikan salah satu tanpa studi performa.
3. **Baris yang belum ada.** Profil, sikap dan catatan konselor bisa belum dibuat. `SELECT ... FOR UPDATE` pada baris yang tidak ada tidak mencegah INSERT. Gate yang dikunci **sebelum** pengecekan keberadaan diperlukan.
4. **Legacy review masih callable.** M-053 menghapus kebutuhan approval konselor dan mengubah UI admin menjadi pemantauan. Namun endpoint `/api/admin/counselor-reports/:id/review` serta RPC historis tetap dapat mengubah status `verified`/`revision_requested`. Ini permukaan penulisan yang perlu dibatasi/prosedur deprecation setelah persetujuan; tidak boleh diam-diam diabaikan atau menjadikan verifikasi wajib lagi.
5. **`service_role` dan tulis langsung.** Mutasi PostgREST REST yang tidak mengikuti gate M-059 dapat melewatinya; uji negative control M-060 membuktikan alasan memasukkan **semua** penulis ke rencana migrasi. Prototipe SQL CI tidak terhubung endpoint sekolah, dan autentikasi individual serta audit atomik belum berlaku pada operasi akademik nyata.

## Pengaman regresi M-061

- `tests/fixtures/m061-source-writer-manifest.json` mencatat 10 permukaan penulisan, modul API, route, definisi SQL, tabel yang memengaruhi snapshot, risiko, prioritas dan kelas penguncian.
- `tests/m061-writer-surface-inventory.test.mjs` memeriksa keberadaan route dan penanda write aktual, memastikan migrasi SQL baru yang memodifikasi tabel sumber **tercatat**, mendeteksi beberapa jalur REST penulis yang belum ada di daftar, memastikan legacy review dan jurnal delete/reinsert tetap diperhitungkan, serta menjamin M-058/M-059 belum diimpor endpoint aktif.
- `.github/workflows/m061-writer-inventory.yml` adalah workflow read-only kecil tersendiri; menjalankan `node --test` tanpa `npm ci`, Supabase, secrets, Docker atau koneksi database. Terpicu saat route, SQL, manifest atau pengujian terkait berubah. Pemeriksaan tersebut **tidak menggantikan** dua jalur CI keamanan dan PostgreSQL utama.
- Pemeriksaan awal terhadap berkas GitHub yang tersedia menunjukkan semua token dan definisi SQL dalam manifest cocok, dan sintaks test JavaScript dapat diparse. **Belum dinyatakan PASS CI** selama runner GitHub Actions tidak dialokasikan.

## Urutan integrasi yang disarankan (BELUM dikerjakan)

1. Sahkan batas operasi, aktor dan scope tiap route beserta kebijakan audit. Pastikan staff/session/izin siswa yang nyata tersedia sebelum implementasi produksi.
2. Uji protokol satu gate untuk penulisan siswa, profil dan sikap lewat **RPC backend sementara** dengan satu transaksi otorisasi + audit + nomor versi. Tidak membuka gate/secret kepada browser.
3. Migrasikan laporan konselor create/edit/submit dan prosedur koreksi yang disetujui; jalur admin review historis perlu disepakati untuk ditutup secara aman tanpa menghapus histori.
4. Tambahkan penguncian **gabungan siswa lama dan baru** untuk create/update jurnal. Uji perubahan tanggal lintas bulan, siswa keluar/masuk, dua editor dan perubahan guru/mapel.
5. Putuskan strategi perubahan label bersama guru/mapel sebelum mengubah endpoint master data. Evaluasi biaya lock/performa dan deadlock.
6. Setelah semua writer terkoordinasi, buat transaksi snapshot yang **mengunci gate, memeriksa seluruh sumber, menghitung hash kanonik dari server/DB, mengautorisasi siswa, menulis audit, dan memasukkan arsip immutable** dalam satu komit. Uji phantom inserts, pencabutan staf, failure rollback, 100+ KBM dan recovery.
7. Baru pertimbangkan migrasi sekolah, review keamanan, QA browser dan persetujuan rilis terpisah. **PR #3 tetap Draft hingga izin eksplisit.**

## Pembatasan tetap

Tidak ada perubahan pada database staging/Production, merge ke `main`, deploy Production, aktivasi login staf/koreksi konselor, pengiriman laporan kepada orang tua atau perubahan desain awal blanko PDF/Excel. M-058/M-059 masih belum lulus pengujian CI karena runner tidak pernah memulai langkah; Preview READY tidak dapat menggantikan hasil PostgreSQL.
