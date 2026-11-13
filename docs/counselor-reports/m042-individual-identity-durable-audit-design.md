# M-042 — Blueprint identitas staf dan audit permanen (CI-only)

**26 Oktober 2026 — status: prototipe PostgreSQL teruji, BELUM digunakan di aplikasi.**  
PR #3 masih **DRAFT**, desain blanko awal tetap; tidak ada migrasi Supabase staging/Production, akun staf baru, laporan resmi atau pengiriman kepada orang tua.

## Alasan pekerjaan ini

M-041 mencatat lima tindakan akademik dalam `console.info` dengan `loginRef` pseudonim. Log ini berguna untuk diagnostik tetapi **tidak durable, tidak atomik dengan transaksi, tidak tahan perubahan admin infrastruktur, dan tidak dapat mengidentifikasi staf manusia tertentu**. Admin utama dan akademik masih memakai **password bersama**, sehingga mereka belum memenuhi syarat pengesahan individu. M-042 sengaja **tidak mengubah** alur tersebut secara diam-diam.

## Prototipe nyata yang dibuat

`tests/fixtures/m042-staff-audit-prototype.sql` membuat schema **`m042_audit_prototype`**, hanya di **PostgreSQL ephemeral milik GitHub Actions**, tidak berada di folder `supabase/migrations` maupun schema produksi `public`.

### Identitas individual (rancangan)

`staff_identities` menyimpan `id` UUID, `provider_subject` unik berupa subjek opaque dari penyedia identitas yang **telah diverifikasi oleh server**, `role` (`academic_admin` atau `academic_auditor`), `active` dan `enrolled_at`. Default **tidak aktif**. Identitas tidak didapat dari nama input pengguna, email yang dikirim browser, atau password bersama. Auditor tidak otomatis berhak menyetujui laporan.

Sebelum diaktifkan, tim sekolah perlu memutuskan penyedia autentikasi per staf (misalnya penyedia OIDC/SSO yang memverifikasi individu), proses pengundangan/penonaktifan staf, hak `academic_admin` versus `academic_auditor`, dan kebijakan MFA. Aplikasi harus memverifikasi identitas server-side, otorisasi, status aktif serta sesi individu **pada setiap operasi sensitif**. Data di `user_metadata` tidak boleh menjadi dasar otorisasi. Jangan menggunakan subjek yang dikirim klien tanpa validasi token penyedia.

### Event audit yang hanya bertambah

`academic_action_events` prototipe memakai `actor_id` FK wajib ke identitas staf, `request_id`, `login_ref`, `action`, `outcome`, `target_type`, `target_id`, `format` terbatas PDF/XLSX, `decision` terbatas verifikasi/revisi, `created_at` dari database dan `id` acak. **Tidak ada kolom isi laporan, nomor wali, nama anak, password, catatan konselor, atau raw cookie.** Identitas target UUID sengaja tidak dicatat pada log `console.info`; pada audit DB privat hanya boleh dilihat auditor yang diberi akses.

- `anon` dan `authenticated` tidak memperoleh hak akses schema/tabel.
- `service_role` hanya boleh SELECT/INSERT event, **tanpa UPDATE/DELETE**. RLS aktif; trigger menolak UPDATE/DELETE termasuk jika grant tidak sengaja diperluas.
- Insert event menolak aktor nonaktif atau berperan auditor, pasangan `action`–`target_type` salah, `format/decision` yang tidak sesuai, `outcome=reused` di selain snapshot, dan duplikasi `request_id+action`.
- Waktu `created_at` ditetapkan oleh server database, bukan jam browser.
- Ini **append-only di bawah peran aplikasi normal**, bukan jaminan WORM. Pemilik schema/superuser dapat mengganti trigger. Masih diperlukan kebijakan backup terpisah, pembatasan akun infra, integrity verification, retensi dan pengawasan.

### Bukti uji, bukan instalasi

`tests/m042-staff-audit-smoke.sql` membuat tiga staf **fiktif**: admin aktif, admin nonaktif, dan auditor aktif; lalu memeriksa insert yang sah, penolakan dua aktor terlarang, aksi-target yang tak cocok, UUID duplikat request/action, akses peran browser, larangan DELETE dari service_role, dan trigger anti-UPDATE sebagai pemilik schema. Seluruh event fiktif di-ROLLBACK. Kedua file hanya dipanggil di job `database-constraints` sebelum tes PostgREST, sehingga DB yang disentuh **hanya runner PostgreSQL CI**.

`tests/fixtures/m042-staff-audit-prototype.sql` **tidak siap dijalankan di staging/Production tanpa review keamanan, pencadangan dan approval migrasi**. Skrip ini tidak membuat staff login yang dapat dipakai untuk autentikasi nyata.

## Gap yang harus diselesaikan sebelum audit dianggap permanen

| Persyaratan | M-042 | Pemilik tindakan |
|---|---|---|
| Skema identitas UUID/peran/staf aktif | Prototipe CI | Engineer + pengelola akademik |
| Pengujian grant, RLS, append-only & aktor | CI smoke | Engineer |
| Login per staf, MFA, revokasi & pengelolaan role | Belum ada | Pengelola + engineer |
| Korelasi aktor pada request melalui identitas provider yang diverifikasi | Belum ada | Engineer |
| Simpan perubahan akademik dan event dalam **transaksi DB yang sama** | Belum ada | Engineer |
| Log ekspor yang kredibel (audit permintaan/hasil penyajian, tanpa mengklaim file berhasil disimpan di perangkat) | Belum ada | Engineer |
| Penyimpanan audit terpasang dan diperiksa dengan retensi/backup serta pembatasan auditor | Belum ada | Pengelola + infra |
| Berkas PDF/Excel sesuai blanko awal | Sudah dari M-023–M-038, tanpa perubahan baru | QA |
| Browser E2E akun individual / Microsoft Excel Print Preview panjang | Belum ada | QA akademik |
| Penerbitan dan distribusi laporan orang tua | **Tetap nonaktif** | Kebijakan sekolah |

**Atomicity:** API bisnis sekarang memakai beberapa panggilan ke database/REST. Memanggil INSERT event setelah operasi bisnis tidak cukup untuk menjamin bahwa keduanya commit bersama. Ketika identitas individual diaktifkan, write RPC untuk mengubah data **harus menulis audit pada transaksi DB yang sama**, dan setiap kegagalan audit menyebabkan rollback perubahan. Endpoint unduh memerlukan event ekspor tersendiri (misalnya `export_requested` atau `export_started`) dan strategi kesalahan sebelum mengirim body; event tidak boleh mengklaim bahwa browser berhasil menyimpan file.

**Privasi:** Jangan menyimpan password, alamat anak, isi rapor, raw JWT/cookie, atau token provider pada audit. Validasi akses auditor dan kebijakan retensi sebelum mencatat target ID pada sistem nyata.

## Rekomendasi tahap berikutnya

1. Rapat pengelola akademik: daftar role individu, siapa boleh verifikasi, siapa boleh menerbitkan, siapa menjadi auditor, dan MFA yang dibutuhkan.
2. Desain onboarding autentikasi individual dan transisi dari shared passwords; **jangan menonaktifkan login yang berjalan tanpa rencana transisi**.
3. Review skema prototype dan rencana migrasi **secara terpisah**, kemudian integrasi transaksi atomik di Preview ketika mendapat izin.
4. Audit akses log dan kegagalan jaringan dengan data fiktif sebelum promosi ke `main` atau Production.
5. Verifikasi visual Microsoft Excel desktop, pencetakan, identitas/tanda tangan serta persetujuan penerbitan secara terpisah.

Tidak ada alasan untuk mengubah desain laporan atau menerbitkan rapor sekarang.
