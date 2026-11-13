# M-142 — Counselor account administration and grant management

**M-142A database candidate; verification pending. M-142 is NOT complete.** No hosted change or approval.

M-141 final regression [Actions #43211680707](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43211680707), tested `24c3d2f70a31a3f04752f9e22eaf96d5cfc9a56a`: all three jobs SUCCESS. M-141 technical PASS; staged/production blocked.

## M-142A database boundary

Separate default-closed database control and explicit staff-to-counselor administration grant, administered only by a trusted operator. Existing individual academic staff session, active role and epoch are rechecked and locked in the same transaction. Grant changes additionally require exact student manage scope. No counselor role escalation. Provision disabled, enable/disable, reset password hash and exact month grant enable/revoke. Account and grant revisions use CAS; absent rows start at revision -1. Per-teacher transaction advisory lock protects absent creation, row locks coordinate with M-141 login/revocation and M-140 writer. Account updates use the M-141 session-revocation trigger. Audit records actor, target, action and revisions atomically; duplicate request rolls back. No passwords/hashes in audit or read DTO. Browser roles cannot execute; service role cannot mutate private tables directly. Separate synthetic seed, no test helper in candidate. M-142A is SQL-only, no new HTTP routes or UI yet.

## Verification

Two offline contracts and three actual PostgREST cases, full existing regression suite; exact-SHA CI required. Runner checks closed barrier before enabling it with disposable SQL, tests provisioning/CAS/reset and exact grant revocation, unchanged archives. Remaining M-142B: independently gated staff HTTP/bootstrap, asynchronous password hashing, scoped account/student navigation UI, concurrent grant revocation and staff authorization race proof, real browser tests and account enrollment/recovery policy. No production deployment, no school data, no report publication. M-095 0/10, M-090 0/14, PR #3 Draft.

## First CI correction

[Actions #43213153840](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43213153840): offline 334/334, focused 2/2, Vite 126 modules and Chromium SUCCESS. M-140 5/5 and M-141 4/4 passed. M-142A candidate SQL installed successfully, but synthetic seed rolled back on duplicate m047_staff_sessions_pkey (reused all-a digest). No M-142A runtime case executed. Cleanup reported. Correction: purpose-bound unique synthetic staff cookie digest, distinct counselor test digests, matching runner and fingerprint. No authorization, SQL candidate or release gate relaxed. Fresh exact-SHA CI required.

## M-142B candidate (verification pending)

Independent default-OFF HTTP/bootstrap and isolated `/staff-preview/counselors` page. Uses existing individual OIDC staff cookie, source-validated purpose-separated CSRF, exact origin, strict limiter and only restricted M-142 RPCs. Async scrypt compatible with M-141; password minimum 12 characters, never echoed or stored in browser persistence. Separate navigation RPC lists only explicit counselor admin scopes and student manage scopes, keyset max 50; no direct REST data. Account and grant actions read revision, send CAS, reload from source; no automatic mutation retry. Candidate adds four offline HTTP/client tests and a fourth actual PostgREST case. Full browser E2E for M-142B, concurrency races and approved operator identity enrollment/reset procedure still required. No live credentials, flags or deployment.

## M-142A corrected baseline

[Actions #43213805974](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43213805974), exact SHA `b34f0f32e7a46b1d0969512aadd7b52eb2a4f208`: all three jobs SUCCESS, focused 2/2, full offline 334/334, Vite 126 modules, M-142A PostgREST 3/3; prior regressions and browser PASS. Technical PASS of A only.

M-142B adds separate synthetic HTTPS Chromium default-OFF and full account/grant UI flows including conflict and reload, plus two real PostgREST lock/revocation tests using isolated test-only probes. Target M-142 total 6 offline contracts, 338 full offline, 6 real PostgREST cases, 13 total Chromium (2 new + 11 prior). Fresh CI required. Browser simulation is not a hosted/database acceptance proof; operational password delivery, identity verification and recovery policy remain a release blocker.

## Final M-142 evidence

[Actions #43214495257](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43214495257), exact SHA `bf80fb21c3c212cdee3d46664fb7c78f32a785e8`: all three jobs SUCCESS, actual M-142 6/6, offline/build and Chromium PASS. Technical milestone complete; operational enrollment and hosted acceptance remain blocked. Next M-143.
