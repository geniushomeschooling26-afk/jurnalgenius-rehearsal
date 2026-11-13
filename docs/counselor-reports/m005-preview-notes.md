# M-005 — Student Monthly Report Preview

**Status:** Draft implementation; not deployed. CI: https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/39738337926

## Purpose
Assemble an **internal, read-only**, per-student/per-month preview based on the monthly parent-report blanko; no PDF, Excel, publish, sign-off or archival happens in M-005.

## Navigation and API
- Admin > Laporan Akademik > **Pratinjau Laporan Siswa**.
- GET `/api/admin/student-report-preview?studentId=<uuid>&month=YYYY-MM`
- All responses require the existing admin HttpOnly session. API has no-store policy, rate limit and explicit fail-closed handling if the rate limiter or source data fail. Never share this endpoint with public users.
- Source module: `server/api/_lib/studentMonthlyPreview.js`.
- No write to Supabase, Google Sheets, daily journals, IFP or a final report table.

## Data provenance / mapping
- Student name, `level`, `code` from `students` by **UUID**, not matching names or code.
- NIS, class, birth, program and guardian contact from `student_academic_profiles` (private).
- Section A KBM per `journal_students.student_id`, joined to `journals` (date/material/teacher/subject), filtered to start-inclusive/end-exclusive calendar-month.
- Section B displays only journal-row attendance counts for `Hadir/Izin/Sakit/Alpa`. No automatic conversion to school's official `Dalam Sesi` totals.
- Section C six administrator-entered draft attitude indicators from `student_monthly_attitudes`; blanks remain blanks.
- Section D **only** `counselor_reports.status = verified` on exact student and month; unsubmitted/draft/revision-pending are never pulled into preview.
- PII and counselor commentary only exist in an authenticated admin preview response, not in teacher master data.

## Explicit unresolved report policies
1. **Attendance semantics**: sample blanko has more KBM rows than reported Hadir sessions. It is unsafe to infer sessions from journal rows or dates without approved school policy.
2. **Session number**: not present in journal schema; rendered as missing, never synthesized.
3. **Skype/Independence**: not attendance enums in journals. Not fabricated from `students.category`.
4. **Grade scale**: A–D in academic draft data is provisional pending academic ratification. School's PSIKO seven indicators must not be remapped automatically to the six parent-report indicators.
5. **Year/semester**: no authorized derivation policy yet; preview explicitly says not established.
6. **Guardian and signature**: lack of complete biodata is surfaced; counselor's internal verified notes still require suitability review before external publication.
7. **Cutoff**: max 1,000 journal rows in preview; truncation is reported. Any truncated preview cannot become final report.

## Security / launch gates
- No finalization/export endpoints or print controls in this milestone. API explicitly returns `finalized:false` and `issuable:false`.
- Preview aggregates from multiple live reads and is **not an immutable snapshot**. The upcoming report issue flow must snapshot approved source revisions atomically and authenticate admin identity.
- Existing shared admin password cannot distinguish individual academic administrators. Review RBAC and sign-off audit before production.
- Tests: `tests/student-report-preview.test.mjs`, plus existing auth, DB and regression CI. Code-only checks are not substitutes for Supabase staging and browser E2E.
- Not deployed; DO NOT MERGE while staging permissions, role policy, and report requirements are unverified.

## Next
M-006: agree on grade/attendance/session policy and report template governance; implement controlled sign-off, immutable archive, PDF/Excel export only afterward.
