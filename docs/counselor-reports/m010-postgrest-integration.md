# M-010 — Isolated PostgREST Integration Gate

**Status:** CI integration test added on PR #3's draft branch. **NOT** a live Supabase staging test. The school-approved compact PDF/one-sheet Excel template was not modified.

## Why this was needed
The previous M-001–M-009 tests covered isolated PostgreSQL constraints and API request mocks but did not directly execute the production PostgREST relationship expression. A 200 response with an incorrect relationship/date filter could otherwise yield an empty or mixed-student monthly report.

## Real SQL/PostgREST coverage
- `server/api/_lib/studentMonthlyPreview.js` now exposes two pure query builders used by the **production reader and by CI**: `buildStudentActivitiesQuery` and `buildVerifiedCounselorQuery`. The payload and route contracts remain unchanged.
- `tests/postgrest-academic-fixture.sql` inserts **synthetic** A/B students, two subjects, teacher, September/October/November journals, and three counselor reports (draft/verified).
- CI database job starts a temporary PostgREST v12 container on the GitHub-hosted runner, connecting to ephemeral PostgreSQL 16.
- PostgREST queries use a short-lived HS256 service-role token generated only for that local test. No real Supabase key or student records are needed.
- `tests/postgrest-query-integration.test.mjs` verifies:
  1. relational KBM query returns student A's October records, with teacher and subject joined;
  2. September/November boundary isolation and empty December;
  3. pagination and strict per-student isolation;
  4. verified counselor description only for student and month; draft never leaks;
  5. unauthenticated PostgREST cannot read sensitive tables.
- The ephemeral `service_role` is configured with `BYPASSRLS` **only inside the disposable CI database** to match Supabase's service-role behavior; `anon` and `authenticated` remain denied.
- PostgREST container is removed after the test, including on failure.
- Existing journal and IFP application screens were not modified.

## Interpretation / boundaries
Passing this test validates **PostgREST query syntax and joins against disposable fake data**. It does NOT verify the real Supabase project's migrations, policy configuration, secrets, production behavior or browser E2E.

Before production, provision separate staging, run M-009 staging smoke, verify two-factor academic role access, review archived PDF/XLSX for real Indonesian text, test account separation and journal/IFP regression, and sign off school attendance/attitude/signatory policy.

**Do not merge PR #3 or deploy until staging validation and explicit approval.**
