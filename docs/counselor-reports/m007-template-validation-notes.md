# M-007 — Blanko-aligned internal draft export and binary preview checks

Date: 2026-10-22
Status: **DRAFT ONLY**. No final issuance, no production deployment.

## Original source and mapping
The reference `Blanko Laporan_SD Real.xlsx` was inspected read-only. Its `REPORT` sheet has sections:
- **A. LAPORAN KEGIATAN BELAJAR MENGAJAR**: HARI / TANGGAL, SESI, MAPEL, GURU, MATERI, KETERANGAN.
- **B. KEHADIRAN (Dalam Sesi)**: HADIR, IZIN, SAKIT, ABSEN, SKYPE, INDEPENDENCE.
- **C. PENILAIAN SIKAP**: KERAJINAN, KESOPANAN, KEDISIPLINAN, TANGGUNG JAWAB, TOLERANSI, KOMUNIKASI.
- **D. CATATAN KONSELOR**: Deskripsi Sikap, Saran.
- Signature spaces: Konselor, Wali Kelas, Kepala Sekolah.
Do not copy the original workbook's personal data, broken formulas or hidden sheets into generated exports.

## Implemented improvements
- `reportDraftLayout.js` builds draft sections A/B/C/D in correct order, with student profile and unsigned placeholders.
- `reportDraftXlsx.js`: authentic XLSX, 2 sheets (**Laporan Bulanan** summary, **Kegiatan KBM** full history), styled headers/sections, merged cells, wrapped text, adaptive row height, printable landscape pages.
- A-section summary shows first 10 KBM entries for readability, with a **visible note** that more entries are in the detail sheet. Full 1,000-entry preview is preserved in the detail sheet.
- Long counselor behavior and follow-up notes are chunked into readable merged rows, not silently omitted.
- All user-supplied strings are `inlineStr`; Excel formula-like text is never written as executable `<f>` cells.
- `reportDraftPdf.js`: A4 pages with colored section bars, repeated internal draft footer, page numbers, explicit unsigned signatories, and corrected inter-section spacing.
- Both formatters require `reportType=internal_preview`, `finalized=false`, `issuable=false`.
- Updated page copy explains that exports are **draft-only**, not official reports.

## Validation
- `tests/report-template-parity.test.mjs`: section order, signatory placeholders, long KBM, XLSX XML styles/formulas, PDF headers, finalized-state guard.
- `tests/generate-report-fixture.mjs` generates **synthetic, non-sensitive** PDF and Excel samples in GitHub Actions.
- `tests/validate-report-fixture.py` validates ZIP CRC, OOXML XML trees, section headings, formula injection, PDF xref offsets, and draft markings.
- GitHub Actions uploads examples as `jurnalgenius-draft-report-samples` (retained 7 days) and attempts PDF first-page render with Poppler.
- Local visual check of synthetic output: 2-page A4 PDF, section bars no longer obscure preceding text; Excel's Mapel column is visible and KBM text wraps. The archive imports as a two-worksheet spreadsheet.

## Known limitations — blocked before parent publication
- **Not a pixel-perfect reproduction** of the original 39-column REPORT sheet; intentionally separates complete KBM into another sheet.
- PDF uses standard Helvetica and ASCII fallback. Names with non-Latin/unsupported characters need embedded Unicode fonts before final parent use.
- Blankos call for attendance **in sessions**, but recorded journals only provide attendance per `journal_students` row. Do not treat that count as official sessions, or invent Skype/Independence status.
- Academic A–D scale, school year/semester, signatory identities, signature evidence, and parent-safe review of counselor notes remain unratified.
- Shared academic password is a role-level secret, **not named administrator identity**, so audit cannot support legal-style sign-off yet.
- Draft snapshot is assembled from multiple reads; official issuance requires consistent source versions/snapshot and a named sign-off.
- Supabase staging, browser E2E and data-security review have not run. Do not merge or deploy this draft.

## Next acceptance gates
1. Owner approves exact template/layout and official academic rules.
2. Introduce individually identifiable academic administrator and final-issuance audit.
3. Implement final snapshot with verified sources, policy version, signatories, document number, and immutable archive.
4. Run staging migration, real PostgREST joins/permissions, browser E2E, A4/Excel print check, and manual regression on journals/IFP.
