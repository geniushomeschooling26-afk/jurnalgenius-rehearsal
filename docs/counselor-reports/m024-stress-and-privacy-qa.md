# M-024 — Report Excel long-text, multi-entry and isolation QA

Date: 2026-10-24. Scope: GitHub branch `feat/counselor-report-foundation` and its Vercel **Preview**, NOT `main`/Production.

## Baseline

M-023 browser-exported Excel for fictional staging student `STG-M015-001` (October 2026) was checked against the user's uploaded sheet `Blanko Laporan_SD Real(1).xlsx` → `REPORT`: 233 styles, the original REPORT B–P grid, aligned MAPEL/GURU/MATERI/KETERANGAN, merged sections, one worksheet, embedded school logo, no executable formulas or named signatures.

## Risk identified in M-024

Excel can contain a complete text value but still **visually clip it** if a wrapped row is limited to 160 or 220 points high. The prior generator also used `.slice(0,32767)` on every cell, silently losing characters over Excel's 32,767-character-per-cell limit.

## Implemented and tested

1. **Normal blanko unchanged** for 0, 1, and 21 KBM activities: print range B2:P84; ordinary one-page layout/brand/sections/styles unaffected. No appendix appears for normal text.
2. 22, 45, and 100 activities stay on one sheet REPORT; section B/C, counselor block and print area move down dynamically. No overlap or missing activity rows.
3. Overflow text receives an explicit `LIHAT LAMPIRAN TEKS LENGKAP - ...` reference in the same cell; its full content is emitted **after the normal role-only signature area**, on the **same REPORT sheet**, as adjacent merged B:P rows holding Unicode-safe 120-character chunks.
   - Activity MAPEL/GURU labels over 120 characters, MATERI/KETERANGAN over 450, and counselor description/recommendation over 550 use the appendix.
   - Generic cell values exceeding Excel's 32,767-character limit also use the appendix rather than being silently truncated.
   - Excel print area automatically expands to contain the appendix; one sheet `REPORT` is preserved.
4. Added a *repeating printable footer* `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`, so even multi-page printed Excel drafts carry internal-only classification. The visible blanko footer remains.
5. Defense in depth: exports include counselor notes **only with `counselor.status === 'verified'`**; submitted/unfinished notes are not copied into the sheet. The source monthly preview independently queries only verified counselor reports.
6. Cross-student fixture tests confirm student A's export never contains synthetic student B's name, parent/guardian or counselor text; and vice versa.
7. Tests cover literal formula strings remaining text and exactly one sheet, with the original school blanko formatting.

Code: `server/api/_lib/reportBlankoXlsx.js`. Regression: `tests/report-blanko-layout.test.mjs`.

## Verification

GitHub Actions contains the security/regression suite plus independent database-constraints suite. The generated synthetic Excel also undergoes a Python ZIP CRC and XML validation preflight. All checks use fictional data and do not read or write production.

To visually inspect in Preview: open Admin → Pratinjau Laporan Siswa → Arsip Draf → Unduh Excel Draf for an existing fake student. Layout refinements are rendered at download time; **do not create a new archive solely to get the improved generator**.

For overflow QA, use synthetic local fixtures (do not insert unusually long content into the real school's production journal). Confirm the one-sheet workbook prints a clearly labeled appendix, content is not clipped and every printed page is identified DRAF INTERNAL.

**No Production deploy, database schema change, credential changes, or PR merge** is part of M-024. Visual user confirmation of a genuinely long real-world Excel export remains outstanding. This is still an **internal draft only**, not a parent-facing official report.
