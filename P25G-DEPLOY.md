# P25G — Supabase History Read

## Tujuan
- Dashboard recent journal membaca Supabase sebagai sumber utama.
- Detail siswa untuk Edit jurnal baru berasal dari Supabase.
- Jurnal lama Google Sheet tetap digabung di background selama masa transisi.
- Submit P25F, Google Sheet mirror, dan Export admin tidak diubah.

## File berubah
- `api/_lib/journalRead.js` (baru)
- `api/journals.js`
- `src/features/journal/journalApi.js`
- `src/features/journal/useJournalState.js`
- `src/features/journal/useJournalActions.js`

## Deploy
Tidak ada migration SQL baru dan tidak ada environment variable baru.

Copy file ke repo lalu:

```powershell
git add api src
git commit -m "Read journal history from Supabase"
git push
```

## Smoke test production
1. Buka Dashboard akun yang sudah memiliki jurnal Supabase.
2. Pastikan Jurnal terakhir muncul cepat.
3. Klik Edit pada jurnal baru dan pastikan data siswa, nilai, akademis, sikap, serta absensi terisi.
4. Simpan perubahan dan cek Supabase + Google Sheet mirror.
5. Pastikan jurnal lama dari Google Sheet masih muncul setelah background legacy load selesai.

## Endpoint test

`GET /api/journals?kakak=Kak%20Ferdi&limit=5`

Response normal:

```json
{
  "success": true,
  "source": "supabase",
  "sessions": [],
  "databaseDurationMs": 123
}
```
