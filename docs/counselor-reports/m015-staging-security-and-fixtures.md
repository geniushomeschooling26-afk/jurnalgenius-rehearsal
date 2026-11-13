# M-015 — Supabase staging: trigger hardening & synthetic integration checks

Date: 2026-10-23
**STAGING ONLY:** `jbalmcdlclnipljkurpe` (`JurnalGenius-Staging`).
**DO NOT TOUCH production:** `qsrkbfxhlhmwsekwcxkx`.

## 1. Security hardening

- Installed `supabase/migrations/20261023000100_trigger_function_execute_hardening.sql` as Supabase migration `jurnalgenius_trigger_function_execute_hardening`.
- Removed direct `EXECUTE` for `PUBLIC`, `anon`, and `authenticated` from `public.record_journal_audit()` and `public.rls_auto_enable()`.
- Both functions remain available to trusted trigger context; journal audit row triggers `journal_audit_insert` and `journal_audit_update` remained enabled after the migration; `ensure_rls` remains a registered DDL event trigger.
- Post-change catalog checks: both `anon_execute` and `authenticated_execute` **false** for both functions. Service-role execution remains available for the journal audit function.
- Supabase Security Advisor: both prior `SECURITY DEFINER` **WARN** findings disappeared; only 12 `RLS Enabled No Policy` INFO findings remain, because the application's tables are server-role-only. Verify any future public grants carefully.
- Independent regression test `tests/trigger-function-hardening-smoke.sql` added to `.github/workflows/counselor-security.yml`. CI initializes the journal trigger schema before running it. Both jobs **PASS**: https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/39889306038.

## 2. Staging-only synthetic records

Inserted via the connected Supabase tool, only into staging (no production export/copy):
- 2 teachers: `STG-M015-COUNSEL`, `STG-M015-TEACH`
- 2 students: `STG-M015-001`, `STG-M015-002`
- 1 subject: `STG-M015-MATH`
- 1 journal: `STG-M015-JOURNAL-01`, dated 2026-10-06
- 2 journal attendance rows (Hadir and Izin)
- 1 automatically created journal audit event
- 1 academic profile with fictitious contact/address, and 1 monthly-attitude record with invented test A/B values (NOT school-approved grades).

**No actual student names, phone numbers, addresses, credentials, or service keys were inserted or logged.**

## 3. Actual staging SQL RPC checks

The following checks were executed against the new staging project's PostgreSQL database, rather than mocked fixtures:
1. Assigned counselor creates a draft for synthetic student A: status `draft`, version 1.
2. A different teacher attempts edit: rejected with `REPORT_NOT_FOUND`.
3. Assigned counselor submits: `submitted` v2.
4. Academic-review RPC requests revision with reason: `revision_requested` v3.
5. Assigned counselor edits: `draft` v4.
6. Counselor resubmits: `submitted` v5.
7. Academic-review RPC verifies: `verified` v6.
8. Six expected counselor audit events were found in order: `created`, `submitted`, `revision_requested`, `edited`, `submitted`, `verified`.
9. Synthetic student B has zero counselor reports: no cross-student contamination.
10. Academic profile and monthly-attitude save RPCs each returned `success:true` with version 1.

**Important:** calls to review RPC directly in Supabase SQL administration context test database logic, **not** the app's admin password/session/origin/rate limit security. Those require testing the Vercel Preview app once connected. These records remain in staging as deliberate synthetic fixture data.

## 4. Outstanding release gates

- Vercel plugin/account not yet connected, so no Vercel Preview environment binding, deployment, or browser E2E was made.
- Do not point Vercel Production to staging, or Vercel Preview to production. Use separate `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, auth-session secrets and rate-limiter config in Preview only, never commit or paste secret keys into chat.
- Verify browser navigation, counselor and academic-admin sessions, preview pagination, internal PDF/Excel exports, logout and existing Jurnal Harian/IFP.
- Long counselor notes and excessive KBM rows need complete PDF output review. Academic grading, official attendance and signatory policy are still not approved. Parent issuance remains disabled.
- PR #3 remains **DRAFT**. No merge or production change.
