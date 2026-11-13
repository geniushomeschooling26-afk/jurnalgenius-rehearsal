# M-012 — Supabase project identification and read-only audit

Provided project URL (2026-10-23):
`https://qsrkbfxhlhmwsekwcxkx.supabase.co`

Project ref: `qsrkbfxhlhmwsekwcxkx`.

**Classification: UNVERIFIED.** Do not assume it is a staging database. It could be the live Supabase project already backing Jurnal Harian and IFP. The URL itself is public metadata and does **not** authorize SQL, grant privileged credentials, or prove that this database is isolated from production.

## Connected app status
Supabase plugin was reported installed in ChatGPT. The SQL/project actions have not been exposed to this session, therefore no real database queries or migrations have been performed here. There are no Supabase project secrets in the repository changes.

## Prepared audit
Run `scripts/supabase-catalog-readonly-preflight.sql` against the **identified and authorized** Supabase project using SQL Editor or a read-only database connection. It selects ONLY PostgreSQL catalog metadata, not student or counselor record rows.

Expected output:
- table existence, RLS and whether anon/authenticated/service_role can read each core and sensitive table;
- RPC function existence and execute grants;
- archive integrity constraint existence;
- presence/absence of the Supabase migration history table.

**Do not apply the M-001…M-009 migrations to this project** unless a human confirms it is a staging environment (or separately approves an intentional production rollout) and a backup/rollback plan exists.

## Interpreting audit
- Missing tables/constraints/functions: the feature-branch migrations have not been applied fully. This is expected if the project is currently a pre-feature production database.
- Any `anon_can_select=true` or `authenticated_can_select=true` on `counselor_reports`, `counselor_report_events`, `student_academic_profiles`, `student_monthly_attitudes`, `student_report_draft_archives`: **security blocker**.
- Any direct `anon_can_execute=true` or `authenticated_can_execute=true` on write/review RPCs: **security blocker**.
- Service role update/delete on append-only archive: **security blocker**.
- Treat successful catalog checks as evidence of schema condition, **not** evidence of accurate role sessions, PostgREST environment configuration, or end-to-end readiness.

## Next
After the project is classified and a Supabase authenticated connection becomes available, execute catalog metadata queries through the connected Supabase tool. If it is production, leave it read-only and provision separate staging. Then apply migrations and test the existing PR on staging, including login, ownership, full counselor review lifecycle, admin protected reports, and PDF/Excel render.

Current release position: **draft PR #3; no merge, no DB mutation, no production deploy**. Approved compact report layout remains unchanged.
