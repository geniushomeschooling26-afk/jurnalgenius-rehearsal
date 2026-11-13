# Update V5 — Edit Jurnal dan Urutan Tanggal

## Perubahan

- Jurnal yang sudah tersimpan dapat diedit dari tombol **Edit Jurnal** setelah submit atau dari kartu **Jurnal Terbaru**.
- Riwayat terbaru dibaca langsung dari Google Sheets, sehingga tetap tersedia setelah browser ditutup atau saat memakai perangkat lain.
- Saat jurnal diedit, seluruh baris sesi lama diganti dengan data terbaru berdasarkan Session Key.
- Jika tanggal jurnal dipindahkan ke bulan lain, data otomatis dipindahkan ke tab jurnal bulan tujuan.
- Setiap submit dan edit otomatis mengurutkan data berdasarkan **Tanggal Jurnal** dari tanggal paling lama ke paling baru.
- Fungsi `applyDatabaseCleanup()` juga mengurutkan seluruh data lama yang sudah ada.

## Penerapan

1. Push seluruh proyek ini ke repository GitHub dan deploy melalui Vercel.
2. Salin isi `gas/Code.gs` ke Google Apps Script yang terhubung ke spreadsheet.
3. Buat deployment Apps Script versi baru.
4. Jalankan `applyDatabaseCleanup()` satu kali untuk mengurutkan data jurnal lama dan memastikan kolom Session Key tersembunyi.
