# M-009 — Staging Readiness & Release Gates

Status: **prepared in draft PR #3; real staging has NOT been exercised**.
Date: 2026-10-22. Owner's approved report layout remains unchanged (compact `report.pdf`-style, one worksheet Excel).

## 1. Preconditions — before any staging migration

- Provision **a separate Supabase staging project**, NOT the production project. Do not use production API keys/connection strings in CI logs.
- Back up staging database; record schema versions and migration sequence.
- Use **synthetic student/guardian/counselor details** only for testing. Do not copy actual minors' data to issue/PR logs.
- Explicitly verify that staging URL/project ID and service key differ from production.
- Prepare distinct secrets for: standard admin login, academic-admin second login, counselor login, JWT/HMAC cookie secrets, and the rate-limiter configuration. Never commit credentials.
- Make sure non-browser service-role API access is server-only. `anon` and `authenticated` must have no direct SELECT for academic, counseling, and draft archive tables.

## 2. Apply migrations only after staging approval

Apply in order, **on staging** and inside an approved deployment window:
1. `20261022000100_counselor_report_foundation.sql`
2. `20261022000200_counselor_write_rpc.sql`
3. `20261022000300_admin_counselor_review.sql`
4. `20261022000400_academic_data_and_attitudes.sql`
5. `20261022000500_student_draft_report_archives.sql`
6. `20261022000600_draft_archive_integrity.sql`

The final additive migration prevents mismatch of student UUID/month and incomplete/truncated activities within saved draft snapshots. It does **not** retroactively validate academic scoring policy or substitute for report issuance review.

## 3. Read-only anonymous-access smoke

The script below does **GET requests only**, carries **no cookies or keys**, and fails unless staging and production hostnames are explicitly distinct.

```bash
JG_STAGING_BASE_URL="https://example-staging.domain" \
JG_STAGING_EXPECTED_HOST="example-staging.domain" \
JG_PRODUCTION_HOST="example-production.domain" \
node scripts/check-academic-staging.mjs
```

Expected: 8 private API routes return **401 JSON**, no redirects or successful personal-data responses. If any route returns 200 or 302, investigate authorization first. Script must **never** be aimed at the production hostname. It should be run manually after staging deploy, not on production or as a scheduled job.

## 4. Authenticated manual acceptance (staging only)

- Standard teacher selects an account: existing Jurnal Harian and IFP still work, **without** gaining academic reports or guardian data.
- Dedicated counselor login sees student list, creates a monthly draft, edits it, submits it. An unrelated counselor session must not edit another counselor's report.
- General admin login without second academic password is denied access to guardian profile, monthly attitudes, counselor review, student preview and draft downloads.
- Second academic password allows authorized admin to review a submitted report, request revision with mandatory reason, or verify it. Draft reports and revisions not yet resubmitted must **never** be treated as verified.
- Academic profile and six monthly attitude fields support empty values, refuse malformed input, and reject stale versions without overwriting another person's edits.
- Monthly student preview includes **only** this student's activities, this reporting month, and verified counselor notes. Counts are per journal entry and **not official sessions**.
- Save a draft archive. Its student, month, source completeness and integrity digest must match. Download the same snapshot in PDF and Excel, then change staging source data and confirm archived exports stay unchanged.
- Confirm PDF stays visually close to the supplied one-page report reference for a usual number of KBM rows; Excel keeps one sheet. Test long text and >24 KBM rows: no silent omission.
- Logout of academic/admin sessions and verify access is blocked on browser refresh and a shared device. Check Cache-Control: no-store, no private data in logs.

## 5. School-policy/identity blockers

**DO NOT approve issuance or merge simply because CI passes.** The following are still unresolved:
- Official attendance counted per session vs. journal entries, plus Skype/Independence handling.
- Ratified meaning and thresholds of attitude grades A–D.
- Semester/academic-year determination; names, permissions, and signatures of Konselor, Wali Kelas and Kepala Sekolah.
- Named individual academic administrator and auditable final sign-off, not only a shared second password.
- Unicode-compatible PDF and review against names on real report (without publishing private fixtures).
- Consent/review of parent-safe counselor text, final report number and immutable issued-report model.

There is **no publish/send/sign endpoint** in the current PR. Export remains `DRAF INTERNAL - TIDAK UNTUK ORANG TUA`.

## 6. Hold/rollback protocol

- If staging tests fail, **do not deploy to production**. Keep PR #3 draft and record the failed step.
- If a staging migration fails, preserve its error log with no PII. Restore staging from its approved backup as necessary; don't delete/alter production records.
- If an already deployed frontend fails, roll back the frontend deployment while preserving append-only data; never destructively revert the new tables without a separate data retention decision.
- A release needs documented staging sign-off, security review, approved academic policy, and explicit human approval to merge/deploy.
