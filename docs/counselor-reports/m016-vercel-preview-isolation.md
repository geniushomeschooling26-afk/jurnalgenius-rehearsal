# M-016 — Isolated Vercel Preview (configuration pending)

Date: 2026-10-23. **Only PR #3 / branch `feat/counselor-report-foundation`.**

## Environment separation

| Scope | Database | Allowed to deploy |
|---|---|---|
| Production | `qsrkbfxhlhmwsekwcxkx.supabase.co` | Leave untouched |
| Vercel Preview for PR #3 | `jbalmcdlclnipljkurpe.supabase.co` | Staging only |

The Vercel plugin is installed in ChatGPT, but the Vercel project/env management actions are **not exposed to this execution session**. Consequently **NO Vercel environment value was viewed or changed, and no preview deployment was launched manually**.

## Implemented fail-closed protections on the feature branch

1. `server/api/_lib/supabase.js`: while `VERCEL_ENV=preview`, reject any Supabase URL other than the exact HTTPS root origin of the designated staging project, **before sending an API request**. Missing URL/key already fails closed. A `sb_publishable_...` key cannot be used as the privileged server credential.
2. Supabase now supports modern `sb_secret_...` **server-only opaque keys** via `apikey` header without a JWT `Authorization` header; legacy service-role JWTs continue to send their Bearer header. See Supabase [API keys guide](https://supabase.com/docs/guides/getting-started/api-keys) for incompatibilities of opaque keys and Bearer.
3. `server/api/_lib/gasConfig.js`: disables all Google Apps Script integrations under Vercel Preview even if the production GAS variables are accidentally inherited. This prevents writes to live Google Sheets. **Facility submissions and sheet mirroring cannot be tested in Preview yet**; provide a separate GAS test deployment and review a follow-up integration before enabling them.
4. `server/api/health.js`: treats database-target or server key mismatch as an explicit configuration problem.
5. `tests/vercel-preview-isolation.test.mjs`: confirms rejection of production/unknown/deceptive URLs, the correct staging URL, GAS block, opaque key handling, and unchanged Production behavior. Executed by `.github/workflows/counselor-security.yml`.

## Vercel Dashboard configuration needed (Preview only)

Select the Vercel app connected to `geniushomeschooling26-afk/jurnalgenius`, verify its Git integration and Preview deployment corresponds to PR #3 before changing any environment value. Go to **Settings → Environment Variables** and scope these variables to **Preview** (preferably only `feat/counselor-report-foundation` branch):

- `SUPABASE_URL` = `https://jbalmcdlclnipljkurpe.supabase.co` (**public project URL**).
- `SUPABASE_SECRET_KEY` = a secret **from the staging Supabase project**, stored as a Vercel sensitive env value. Do not use production keys and do not put secret values in GitHub or chat.
- `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`: **staging-specific** admin login hash and session secret.
- `ACADEMIC_ADMIN_PASSWORD_HASH`, `ACADEMIC_ADMIN_SESSION_SECRET`: distinct staging-only academic login hash/session secret.
- `COUNSELOR_PASSWORD_HASH`, `COUNSELOR_SESSION_SECRET`: distinct staging-only counselor hash/session secret.
- `COUNSELOR_TEACHER_CODE` = `STG-M015-COUNSEL`, already present as dummy teacher in the staging database.
- `SUPABASE_WEBHOOK_SECRET` = distinct staging-only webhook shared secret if testing webhook endpoints; no live Supabase webhook should point at this Preview.
- `ALLOWED_ORIGIN` = confirmed actual Preview origin, if this optional variable is in use.

Do not duplicate Production or Preview credentials. `VERCEL_ENV` is set by Vercel; **do not fake it by adding a custom Preview variable**. Do **not** add `GAS_WEB_APP_URL` or `GAS_API_SECRET` with production values to Preview; the current code also blocks GAS by design.

To generate a staging-only hash, use `createAdminPasswordHash()` from `server/api/_lib/adminPassword.js` in a trusted local environment. Use unique, strong passwords. Session secrets require 32+ characters and must not be committed.

After editing variables, create or redeploy **only the Preview deployment** of PR #3. Confirm the deployed commit includes the environment guard, before entering any credentials or testing write operations.

## Acceptance checks on real Preview

1. `GET /api/health` returns `ok:true`, `database:'connected'`, `sheetMirror.configured:false`, and a matching feature-branch release commit. 500 `SUPABASE_PREVIEW_PROJECT_MISMATCH` indicates fail-closed preview misconfiguration; do not bypass the guard.
2. Anonymous private endpoints return **401 JSON**. The read-only smoke script `scripts/check-academic-staging.mjs` can be used once the exact staging and production **Vercel hostnames** are verified; these are **not** Supabase hosts. If Vercel Deployment Protection responds with an HTML authentication page, use an approved authenticated testing channel rather than disabling protection.
3. Counselor logs in with the staging-only credentials, reads the two dummy students and month `2026-10`, and only sees their own reports.
4. Academic admin logs in using staging-only primary and secondary credentials, reviews verified counselor details, edits dummy biodata and six dummy attitude aspects, and generates an **internal draft** preview and archive.
5. Verify compact PDF, one-sheet Excel, no false student/session totals, logout, cookie privacy, and that the live Google Sheet never receives test records.
6. No approval/issuance for real parents; PR remains draft and Production is unchanged.

## Status

- Staging Supabase DB: initialized and integration-tested with fictional records.
- PR #3 Preview **runtime URL, environment variables and end-to-end browser tests: NOT VERIFIED**.
- Changes are limited to feature branch, not deployed/merged to production.
