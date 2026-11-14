# M-144A4-S2 — Auth-only landing and exact hosted issuer binding

Status: CI candidate; hosted staging BLOCKED. Baseline S1 f236e0f0e9dd4ba0dfcbf05aefae58c27a99cba7, run 43550440289 (29/29, 21 protected objects). M-144A3 verified f3b157eab99a2df1807330da841e5382ce89ba85 (3 workflows, 8 jobs).

## Reviewed source delta

- Exact staging provider, issuer, authorize/token paths, app origin, callback generated from pinned app. No arbitrary HTTPS provider, including legacy student preview mode. Existing signature, nonce, state, PKCE, attempt binding, directory and M-138 session code unchanged.
- Explicit internal fixture dependency selects only exact S3 or M131 loopback fixture, with rehearsal GitHub Actions process guard and absent hosted credentials. No HTTP or environment fixture selector. Mock-only tests use exact hosted metadata strings and intercepted transports; no hosted provider access.
- Separate default-OFF server `JG_STAFF_OIDC_AUTH_ONLY_MODE=preview` and browser `VITE_JG_ACADEMIC_AUTH_ONLY_MODE=preview`; require repeat-consent, aligned provider/app origin/client ID/public-key type, and matching browser flags. Student/master/data writer, related preview and conflicting UI flags must remain unset. Existing flag-off student landing and legacy tests retained.
- Actual `/staff-preview/session` React route uses existing same-origin logout-bootstrap (requires active academic-admin M-138 session in auth-only mode), purpose-separated CSRF and logout/revoke. Both requests require `X-JG-Staff-Auth-Only: preview` in addition to existing preview header. Auth-only UI cannot accept legacy server proof. No identity data, persistent token, student request or new API entrypoint. False/unconfirmed revocation is not success.
- Student collection/detail/status/bootstrap actual API wrappers reject auth-only mode before legacy fallback. Consolidated router blocks non-OIDC admin data/login surfaces in auth-only mode, including old admin credentials. Teacher/counselor routes and credential implementations are unchanged; no email migration. Auth-only mode is not a replacement for their independent authentication.
- S3F harness builds actual auth-only page and separate default-OFF build; verifies actual database issuance/revoke, first and repeat login, no academic API calls from UI, six student API method/route pairs denied, four non-OIDC admin probes denied, and existing real provider negative cases. Prior S3 legacy flag-off real provider path remains.
- M138 test fixture SQL issuer hash updated to match the pinned issuer (test fixture only, no migration or pack changes). M131 synthetic loopback preserved.
- S1 original auditor, manifest, tests and document remain immutable. Historical S1 workflow explicitly checks out S1 SHA, and current successor gate verifies exact file-level delta and approved changed-file Git blob IDs, original S1 evidence, old M144A gate and release flags. Historical workflow success is not current-candidate evidence.
- No package, lockfile, database migration, clean pack, deployed configuration or writer gate changes. Hosted gates remain 0/13. No hosted access, secrets, deployment, production or writer activation.

## CI acceptance

Require S2 successor source contracts, S2A SDK, real Auth/Chromium, full regression on identical SHA. Historical S1 workflow deliberately tests S1, not S2. Record run IDs and actual markers only after success. Do not claim hosted staging readiness.

## S2-R1 regression reconciliation

Initial candidate 682637dad878a1a97c9565ff375903f347e6d18e: source successor run 43551908543 PASS; SDK run 43551908566 PASS; historical S1 recheck 43551908574 PASS (S1 checkout). Full regression run 43551908546 job 132316083286 failed at M-132 HANDOFF because its historical literal required an unconditional student landing. R1 replaces only that obsolete literal with the exact conditional two-landing expression, requires exact provider and mode-bound proof checks, and retains every existing M-132 gate, old manifest and blocker state. Adds a focused regression assertion. The S1 evidence remains immutable; the S2 successor records exact changed paths and blob IDs. Re-run all current-candidate workflows; no hosted approval follows.
