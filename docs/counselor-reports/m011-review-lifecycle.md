# M-011 — Full Counselor Review Lifecycle (Real PostgREST)

**Date:** 2026-10-22
**Status:** Integration CI complete on **draft PR #3**. This is NOT a deployment or staging acceptance.
**Reference layout:** The user-approved compact report PDF (one page for typical attendance) and single-sheet Excel are intentionally unchanged.

## Delivered and tested
The milestone expands the ephemeral PostgreSQL 16 + PostgREST v12 integration suite introduced in M-010. The new file `tests/postgrest-counselor-workflow.test.mjs` calls the real SQL RPCs through a local PostgREST HTTP endpoint, using synthetic counselor, student, school data and a local-only service-role JWT.

Tested status flow:
1. Counselor creates a new **draft**, version 1; only the assigned counselor can modify it.
2. Submitting with empty notes fails. The counselor saves completed text, version 2.
3. A stale edit returns `VERSION_CONFLICT`; another teacher gets `REPORT_NOT_FOUND`.
4. Counselor submits, version 3. Admin cannot request a revision without a reason.
5. Admin requests revision, version 4. The report is **excluded** from the verified counselor query.
6. Counselor revises, version 5, and submits again, version 6.
7. Stale admin approval fails; approval of correct version results in **verified**, version 7.
8. Exact student+month verified PostgREST query returns only the final revised notes.
9. Re-reviewing a verified report is refused; duplicate student+month creation is refused.
10. Seven append-only audit actions and their version/role sequence are verified against `counselor_report_events`.
11. Anonymous clients cannot call `counselor_write_report` or `admin_review_counselor_report` RPCs.

No new tables, schema migrations, real user data, or production credentials are involved. Existing Jurnal Harian, IFP and compact report generation code remain unchanged.

## Evidence
- CI: https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/39814037184
- CI jobs: `security-and-regression` and `database-constraints` both passed.
- New source: `tests/postgrest-counselor-workflow.test.mjs`
- Workflow: `.github/workflows/counselor-security.yml`; integration now runs both report read/join tests and the full counselor review lifecycle.
- CI checks validate data integrity and authorization at PostgREST/RPC level, **not** browser session UX.

## Required gates before release
1. A separate Supabase **staging** database and Vercel staging URL with staging-only credentials; the existing Vercel preview alone does **not** establish DB isolation.
2. Apply approved migrations to staging after backup; run M-009 anonymous-access smoke against explicit non-production hostname.
3. Browser E2E and human acceptance across counselor login, draft/revision, academic password, monthly preview, PDF/XLSX and logout.
4. Academic policy sign-off: official attendance per session, grading A–D, semester/year, signatories and parent-safe counselor narrative.
5. Individual staff identity/auditable final sign-off before official issuance; the shared academic password is insufficient for named approval.

**Do not merge PR #3 or deploy production before all gates.**
