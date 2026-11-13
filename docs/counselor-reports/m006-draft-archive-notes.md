# M-006 — Private academic access, immutable DRAFT archives & exports

Status: **code complete for draft-only workflow; NOT ready for real parent issuance**.
Date: 2026-10-22. Scope: PR #3 draft branch.

## Implemented
1. **Second academic password**. Existing general admin login is not enough for private:
   - `ACADEMIC_ADMIN_PASSWORD_HASH` (scrypt-v1; hash with the project's existing password hash helper)
   - `ACADEMIC_ADMIN_SESSION_SECRET` (at least 32 chars; unique and secret)
   - `GET/POST/DELETE /api/admin/academic-session`
   - Cookie `jg_academic_session`: HttpOnly, SameSite=Strict, Secure under HTTPS, four-hour TTL.
   - Base admin logout/re-login clears the academic cookie.
   - Server guard `requireAcademicSession` now protects counselor-review, private profile, attitude, student preview, draft archive and draft export APIs.
   - UI `AcademicAccessGate` verifies the second session **before mounting private pages**.
   - This is still a *shared password* design, not named per-person accounts. It DOES NOT prove which individual signed a document. Do not mark parent report as officially issued without named accountability.

2. **Immutable DRAFT snapshots**:
   - Migration `supabase/migrations/20261022000500_student_draft_report_archives.sql`.
   - Table `student_report_draft_archives`: student UUID, month, raw internal preview JSON, SHA-256 digest, and draft-only check constraints.
   - No browser DB privileges; service role has SELECT/INSERT, NOT UPDATE/DELETE.
   - Duplicate snapshot hashes are reused. A snapshot cannot be overwritten via application API.
   - Source preview is assembled via multiple reads, NOT a single consistent database transaction: archive creation is for staff review, not evidence of a finalized term report.
   - Truncated (>1,000 rows) monthly activity previews are rejected for archiving.

3. **Admin draft archive APIs**:
   - `GET/POST /api/admin/report-draft-archives` with student UUID/month.
   - `GET /api/admin/report-draft-archives/:id` to re-open a snapshot.
   - `GET /api/admin/report-draft-archives/:id/export?format=pdf|xlsx`.
   - All protected by general-admin PLUS academic-admin sessions, no-store headers and distributed rate-limit fail-closed behavior.
   - Stored snapshot SHA-256 is recomputed and compared before it may be exported. Hash protects against accidental modification, not a fully privileged database operator.

4. **DRAFT exports**:
   - XLSX is genuine OOXML ZIP with sheets `Laporan Bulanan` and `Kegiatan KBM`, not CSV renamed to .xlsx; all user data is written as text, not formulas.
   - PDF is self-contained A4, paginated and marked `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`.
   - Both exports come **only from the snapshot**, not live data at download time.
   - Native PDF currently uses built-in Helvetica with ASCII fallback; unusual Unicode names may lose exact glyphs. Final PDF requires embedded Unicode fonts and visual verification before release.
   - Draft Excel/PDF layout is a functional export, NOT a pixel-perfect reproduction of the supplied parent-report Excel blanko. Final template review remains open.

## Hard release blockers
- Official attendance totals require school-approved counting: journal rows are not the same as session-level attendance. No implicit absent sessions; no Skype/Independence mapping.
- A–D grading policy (meaning, rubric, how/when finalized) must be ratified. PSIKO's seven categories do not map directly to six parent-report categories.
- School year and semester, signatories, signatures, parent-safe text review and report number scheme must be approved.
- Named academic administrator identity + review/audit must be introduced before official sign-off.
- Production-ready final PDF requires Unicode font embedding and test against real school blanko layouts.
- Supabase staging migration, E2E tests and data access audit not yet run.
- **No final/publish/send endpoints are implemented**; no final parent report is issued or downloadable.

## CI
- Node auth/API/build checks include `academic-role-auth.test.mjs`, `report-draft-formats.test.mjs` and `report-draft-download.test.mjs`.
- PostgreSQL 16 transient CI runs M-001…M-006 migrations and `report-draft-archive-smoke.sql`.
- The CI tests are not a substitute for validating the PDF/XLSX rendering in Excel/PDF viewers and staging.
- Production database and `main` are untouched.

## Next steps
Formalize school policy, review role model and sign-off identity, add final report number and semester, implement verified/signed snapshot issuance, produce exact PDF/Excel school template, and perform staging/manual acceptance before rollout.
