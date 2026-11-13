# M-018 — Staging admin, academic, counselor authentication

Date: 2026-10-23.

## Environment isolation already verified

Vercel project `jurnalgenius`, branch `feat/counselor-report-foundation` (**Preview ONLY**).
Supabase staging: `jbalmcdlclnipljkurpe`, with synthetic active counselor `STG-M015-COUNSEL`.
Production Supabase `qsrkbfxhlhmwsekwcxkx` and Production Vercel environment **must not be modified**.

Three new, independent, cryptographically generated **HMAC session secrets** were installed directly into the branch-specific Vercel Preview sensitive environment variables:
- `ADMIN_SESSION_SECRET`
- `ACADEMIC_ADMIN_SESSION_SECRET`
- `COUNSELOR_SESSION_SECRET`

The secrets are stored only in Vercel's protected environment configuration, not in this repository or chat. Each is high-entropy and distinct. They replace only the invalid **Preview branch** placeholders. No inherited Production secret was read.

## Staging passwords: owner action required

The three authentication password hashes are intentionally **NOT provisioned**. Existing branch variables `ADMIN_PASSWORD_HASH`, `ACADEMIC_ADMIN_PASSWORD_HASH`, and `COUNSELOR_PASSWORD_HASH` still contain invalid placeholders. It is a **hard release/test blocker**: users cannot log in until their chosen staging-only password hashes are installed.

### Prepare hashes privately on a trusted computer

Run in the checked-out `feat/counselor-report-foundation` repository with Node 24:

```powershell
node scripts/hash-staging-password.mjs admin
node scripts/hash-staging-password.mjs academic
node scripts/hash-staging-password.mjs counselor
```

The interactive tool uses no-echo password entry (including Windows PowerShell), rejects passwords shorter than 12 characters, asks for a confirmation, generates a salted **scrypt-v1** hash using the app's real authentication helper and verifies it before printing. **Only the hash, not the password, is printed.** Never provide the password as a shell argument, Git commit, chat message, spreadsheet or API query.

Pick a different strong staging-only password for each role, and store the passwords in a password manager. Each run prints the exact target variable name and generated hash.

In **Vercel → jurnalgenius → Settings → Environment Variables**, find the record specific to **Preview / branch `feat/counselor-report-foundation`** (not the shared entry also targeting Production). Replace ONLY that branch-specific variable value with the corresponding generated hash. Do not edit the Production or shared Production+Preview entry.

### What stays intentionally disabled
- No real Google Apps Script integration in Preview. Its Vercel variables are placeholders, and both `gasConfig.js` and `syncAuth.js` reject outgoing Preview activity.
- `SUPABASE_WEBHOOK_SECRET` staging placeholder is not a production token.
- `ALLOWED_ORIGIN` placeholder does not prevent same-host HTTPS Preview origin, which requestSecurity.js explicitly allows.

## Verification after the three hashes are saved

1. Redeploy a new **Preview** of PR #3 to pick up the three password hashes and new session secrets. Prior READY deployments keep their older env snapshots.
2. Confirm `GET /api/health` reports `ok:true`, `database:connected`, `sheetMirror.configured:false`.
3. As admin, log in with the privately stored staging password; verify cookie `HttpOnly; Secure; SameSite=Strict`.
4. Admin academic login must require both the primary admin session **and** a second distinct password; regular admin should get `401 ACADEMIC_UNAUTHORIZED` on student profile and report.
5. Log in as the synthetic counselor (`STG-M015-COUNSEL`); verify the 2026-10 fictional verified report, notes, and that unrelated student B has no report.
6. Use only synthetic records to test counselor editing, new monthly drafts, admin verification, internal PDF and one-sheet Excel. No parent delivery or issuance.
7. Verify logout, CSRF cross-origin refusal, rate limits and that Google Sheets receives no staging writes.

## Evidence, boundaries

- Authentication tests: `tests/counselor-auth.test.mjs`, `tests/academic-role-auth.test.mjs`, `tests/staging-password-helper.test.mjs`.
- CLI: `scripts/hash-staging-password.mjs`; no external packages or insecure plaintext password arguments.
- CI: all checks pass at https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/39908848276 .
- Checked staging metadata: `STG-M015-COUNSEL` teacher exists and `is_active=true`.
- **No browser login/E2E was executed yet**, because the three owner-known hash values have not been set and protected Preview HTTP access is restricted.

## Rollout restriction

PR #3 stays DRAFT. Production Vercel/Supabase unchanged. User/student real data stays entirely in Production. Do not merge, issue official reports, or remove staging protections.
