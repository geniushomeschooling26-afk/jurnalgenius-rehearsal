# M-036 — Riwayat arsip draf lengkap dan pagination stabil

**Tanggal:** 24 Oktober 2026. **Lingkup:** `feat/counselor-report-foundation` (Vercel Preview) dan data pengujian fiktif. **Desain blanko awal PDF/Excel tetap dipertahankan.**

## Temuan

Sebelumnya `listReportDraftArchives()` selalu memakai `order=created_at.desc&limit=50`. Bila ada lebih dari 50 versi untuk siswa/bulan yang sama, sisanya tetap tersimpan di database tetapi tidak dapat diakses dari daftar admin.

Urutan hanya berdasarkan `created_at` juga belum deterministik bila dua atau lebih snapshot dibuat pada timestamp sama, seperti ketika batch insert. Pagination offset akan terdorong saat ada snapshot baru, berpotensi menampilkan ID yang berulang dan melewati ID lainnya.

## Perubahan M-036

1. **Keyset pagination, 20 item/halaman** berdasarkan `created_at.desc,id.desc` (ID UUID menjadi pemecah timestamp kembar). Backend meminta 21 baris untuk mengetahui apakah arsip berikutnya tersedia; tidak melakukan count yang berat.
2. `buildDraftHistoryQuery()`, `formatDraftHistoryPage()`, dan `listReportDraftArchivePage()` memvalidasi query dan respons PostgREST. Cursor encoding base64url berisi versi, ID siswa, bulan, timestamp asli dengan presisi mikrodetik, dan ID arsip; cursor siswa/bulan lain ditolak dengan `422 DRAFT_HISTORY_CURSOR_INVALID`.
3. GET `/api/admin/report-draft-archives?studentId=...&month=...&cursor=...` mengembalikan `archives`, `hasMore`, dan `nextCursor`. Hanya admin akademik yang berhak mengaksesnya sesuai mekanisme autentikasi yang telah ada.
4. Panel **Arsip Draf & Ekspor Internal** mempunyai tombol `Muat Arsip Sebelumnya`, hanya tersedia jika ada halaman lanjut. Tombol memanggil API untuk konteks siswa/bulan saat itu, memperpanjang daftar tanpa menyisipkan arsip ganda, dan tetap menolak respons terlambat ketika pilihan berganti.
5. Setelah admin membuat snapshot baru ataupun menggunakan snapshot identik yang sudah ada, daftar dimuat ulang dari halaman pertama. Snapshot lama tidak dihapus atau dimutasi.
6. Server dan browser menolak entri salah scope, metadata rusak, entri ganda berdasarkan ID atau checksum, cursor berulang, dan urutan hasil yang tidak masuk akal. Tidak ada migrasi/skema baru.

## Bukti pengujian

- `tests/report-draft-history.test.mjs`: 43 arsip timestamp sama, halaman 20+20+3, token lintas siswa/bulan ditolak, entri duplikat dan salah urut ditolak, serta tombol UI dan refresh setelah save teruji.
- `tests/postgrest-draft-history.test.mjs`: **PostgreSQL + PostgREST asli pada runner CI yang terisolasi**, mengirim satu batch berisi 45 snapshot fiktif dengan `created_at` identik. Tiga request GET harus menghasilkan **20+20+5** entri dan 45 ID unik. Kemudian insert snapshot baru dan buktikan pagination lama tidak bergeser.
- Tes M-034 tentang autentikasi/scope, M-035 tentang idempotensi, dan seluruh regresi PDF/Excel asli dijalankan kembali dalam workflow.

## Batas dan tindak lanjut

- Riwayat disajikan halaman demi halaman; ini bukan ekspor massal, bukan perubahan aturan retensi, dan tidak menambah akses baru bagi orang tua.
- Snapshot identik masih satu arsip; perubahan materi menghasilkan versi historis baru yang tidak menimpa versi lama.
- Pengujian interaksi browser nyata pada staging (klik cepat, jaringan lambat) tetap disarankan walaupun tes unit dan PostgREST lulus.
- PR #3 **tetap Draft**; jangan merge ke `main`, mengubah Supabase Production, menerbitkan laporan resmi, atau mengaktifkan desain prototipe alternatif M-030.

**Keputusan pengguna tetap berlaku:** desain awal PDF/Excel sudah cukup. Tidak ada perubahan template ataupun usulan redesain baru.
