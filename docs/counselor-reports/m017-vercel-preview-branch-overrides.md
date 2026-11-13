# M-017 — Vercel Preview branch environment isolated (credentials intentionally pending)

Date: 2026-10-23.

## Verified Vercel ownership / deployment

Vercel project `jurnalgenius`: `prj_ruDWNKO9mQ9psUZblcDI4msj9uHE`, under account/team `team_1fEnCrtvCQmhrO5gSJesdScK`.
Branch `feat/counselor-report-foundation` has a Vercel Preview build with `READY` status; that state only means build readiness, not working Supabase/auth config. No Production deployment was triggered.

The Vercel integration works without explicit `teamId` on API calls; including that team ID produced an unrelated 403 scope error. **Do not upgrade Hobby merely for this**.

## Branch-scoped Vercel environment values created

All values below have `target=['preview']` AND `gitBranch='feat/counselor-report-foundation'`. They override project-wide shared Preview values *only for this branch*. Existing Production-scoped environment entries remain unchanged.

### Non-secret and ready
- `SUPABASE_URL`: `https://jbalmcdlclnipljkurpe.supabase.co`
- `COUNSELOR_TEACHER_CODE`: `STG-M015-COUNSEL` (synthetic teacher already in staging database)
- `ALLOWED_ORIGIN`: a disabled placeholder; the request-security helper accepts the actual same-host HTTPS Preview origin independently.

### Deliberately NOT configured — must replace in Vercel's protected environment UI
- `SUPABASE_SECRET_KEY`: invalid placeholder, **never** production secret, should be Supabase **staging-only** modern `sb_secret_...` key (or legacy service_role JWT). The Vercel function refuses invalid placeholders in Preview **before making any outbound request**.
- `ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET`: staging-only credentials; values are currently invalid placeholders to prevent production admin passwords/cookies being reused.
- `ACADEMIC_ADMIN_PASSWORD_HASH` and `ACADEMIC_ADMIN_SESSION_SECRET`: staging-only academic login credentials; currently invalid placeholders.
- `COUNSELOR_PASSWORD_HASH` and `COUNSELOR_SESSION_SECRET`: staging-only counselor credentials; currently invalid placeholders.
- `SUPABASE_WEBHOOK_SECRET`: invalid/disabled staging placeholder, **never** reuse Production webhook secret.
- `GAS_API_SECRET` and `GAS_WEB_APP_URL`: disabled Preview placeholders; actual Google Apps Script integration is blocked in Preview until an isolated test spreadsheet is provisioned.

### Security implications
The older project variables were scoped to both Production and Preview and have **not been edited or deleted**. This branch has explicit Preview-only overrides for the variables above; users must test a NEW deployment built **after** the override creation. Historical deployments retain the environment captured at their deployment time.

The code on this PR also provides defense in depth:
- `supabase.js` allows only staging Supabase hostname under `VERCEL_ENV=preview`; modern `sb_secret_...` credentials send only the `apikey` HTTP header, never a fake JWT Bearer; invalid placeholder fails before fetch.
- `gasConfig.js` blocks all Google Apps Script connections under Preview.
- `syncAuth.js` blocks sheet-sync webhook calls in Preview independently of shared/inherited webhook secret.
- All corresponding behavior is covered in `tests/vercel-preview-isolation.test.mjs`.

## Next action: put staging-only secrets into the Vercel Dashboard (NOT chat/GitHub)

1. Supabase: open **JurnalGenius-Staging** (ref `jbalmcdlclnipljkurpe`) → **Settings → API Keys**. Create/use a staging secret API key. Store the value directly into **Vercel project jurnalgenius → Settings → Environment Variables → Preview / Git branch feat/counselor-report-foundation** as `SUPABASE_SECRET_KEY`, replacing the branch-only placeholder. **Never paste the key in chat**.
2. Generate separate strong *staging* admin, academic admin, and counselor passwords. The app uses `createAdminPasswordHash` (scrypt-v1), **not raw plaintext**. Generate hashes locally with the checked-in helper in `server/api/_lib/adminPassword.js`. Put their hashes in `ADMIN_PASSWORD_HASH`, `ACADEMIC_ADMIN_PASSWORD_HASH`, `COUNSELOR_PASSWORD_HASH`. Storing the raw password as *_HASH will fail.
3. Create independent random 32+ character secrets for `ADMIN_SESSION_SECRET`, `ACADEMIC_ADMIN_SESSION_SECRET`, `COUNSELOR_SESSION_SECRET` in the Preview branch scope. These must not equal production secrets.
4. `SUPABASE_WEBHOOK_SECRET` may stay disabled because Preview sync callbacks deliberately return 401. GAS settings must stay disabled; no testing against the live school's Google Sheets.
5. Create a **new Preview deployment** from the Git branch after updating secrets, verify expected commit SHA and `GET /api/health` returns connected DB, then run `scripts/check-academic-staging.mjs` against the verified Vercel Preview host and verified Production host (never a Supabase hostname).
6. Test counselor/admin actual browser login, monthly report preview with synthetic student A/B, access separation, PDF/Excel output, sign-out, and parent privacy.

## Current status

- **M-017 code and environment isolation prepared**.
- Branch-specific placeholder values will intentionally make most authenticated app features unavailable until credentials are replaced.
- Preview E2E, staging-linked Preview health, actual PDF/XLSX and protected API verification **NOT COMPLETE**.
- PR #3 DRAFT; Production Supabase and Vercel Production untouched.
