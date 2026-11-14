# M-144A3-S3G — Final candidate regression & evidence closure

Decision: **FINAL PASS — REHEARSAL ONLY**.
Verified 2026-11-14 UTC. Production readiness remains false; writer activation remains false. No deployment approval.

## Immutable tested candidate

Repository: `geniushomeschooling26-afk/jurnalgenius-rehearsal`
Branch at verification: `feat/counselor-report-foundation`
Tested SHA: `f3b157eab99a2df1807330da841e5382ce89ba85`
Prior real-provider baseline: `a7e97f0461e0b405911ae01a9fb9383de7a6a407` (run 43421152696).

The tested S3G commit changed workflow trigger coverage and documentation only relative to the passing R2 source. All three final workflows finished successfully on the identical tested SHA. The evidence-recording commit containing this document is documentation-only and is not itself represented as the tested SHA.

## Final CI evidence

| Workflow | Run | Job | Conclusion |
| --- | --- | --- | --- |
| S2A SDK candidate | [43549220646](https://github.com/geniushomeschooling26-afk/jurnalgenius-rehearsal/actions/runs/43549220646) | 132307559706 | PASS |
| S3F real disposable Auth / Chromium | [43549220599](https://github.com/geniushomeschooling26-afk/jurnalgenius-rehearsal/actions/runs/43549220599) | 132307559634 | PASS |
| Full regression: browser HTTPS | [43549220629](https://github.com/geniushomeschooling26-afk/jurnalgenius-rehearsal/actions/runs/43549220629) | 132307559838 | PASS |
| Full regression: M-077 Docker / PostgREST | 43549220629 | 132307559967 | PASS |
| Full regression: PG16 clean pack / concurrency | 43549220629 | 132307559983 | PASS |
| Full regression: PG17 clean pack / concurrency | 43549220629 | 132307559997 | PASS |
| Full regression: PG17 backup / restore | 43549220629 | 132307560005 | PASS |
| Full regression: offline QA / build | 43549220629 | 132307560122 | PASS |

Total: 3/3 workflows, 8/8 jobs. Failure-only uploads were skipped as expected.

## Real provider runtime evidence

Log: [job 132307559634](https://github.com/geniushomeschooling26-afk/jurnalgenius-rehearsal/actions/runs/43549220599/job/132307559634).

- `PLAYWRIGHT_IMPORT_PASS`; committed isolated Playwright 1.65.0 lock, install and audit passed; application M-139 lock unchanged.
- `M144S3_APP_DB_READY 14 baseline / 13 clean packs / zero students`
- `M144S3_STAGE AUTH_HEALTH`, `DISCOVERY_JWKS`, `PUBLIC_CLIENT_AND_SYNTHETIC_USER`
- `M144S3_STAGE ACTUAL_SDK_CONSENT_AND_M138_CALLBACK`
- `M144S3_STAGE ACTUAL_RS256_NONCE_PKCE_SESSION_REPLAY_REVOKE_PASS`
- `M144S3_STAGE REPEAT_CONSENT_OBSERVED_BLOCKED` and `S3_LEGACY_FLAG_OFF_REAL_FIRST_LOGIN_AND_NEGATIVES_PASS`: flag-off path remains fail-closed.
- `M144S3F_BROWSER ACTUAL_UI_BUILD_PASS`
- `M144S3F_BROWSER FIRST_LOGIN_AND_LOGOUT_PASS`
- `M144S3F_BROWSER REPEAT_LOGIN_NEW_SESSION_REPLAY_AND_LOGOUT_PASS`
- `M144S3F_BROWSER FOREIGN_AUTHORIZATION_ID_DENIED_BEFORE_PASSWORD`
- `M144S3F_BROWSER FORGED_STATE_DENIED_BEFORE_EXCHANGE`
- `M144S3F_BROWSER UNKNOWN_STAFF_REAL_TOKEN_DENIED`
- `M144S3F_BROWSER EXPLICIT_DENIAL_NO_SESSION`
- `M144S3F_BROWSER MISSING_TICKET_DENIED_NO_OUTBOUND_NETWORK`
- `M144S3_NEGATIVE_PASS` for unknown, inactive, auditor, wrong-pkce and wrong-nonce.
- `M144S3F_BROWSER REAL_CHROMIUM_FIRST_REPEAT_LOGOUT_NEGATIVES_PASS`
- `M144S3_STAGE S3F_REAL_PROVIDER_BROWSER_COMPLETE`
- `M144S3_REAL_PROVIDER_REHEARSAL_COMPLETE`

## Locked registry images

All three `M144S3F_IMAGE_LOCK_PASS` markers observed. Registry manifest digest and local linux/amd64 image ID verified respectively.

| Image | Registry digest | Image ID |
| --- | --- | --- |
| postgres | sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929 | sha256:50903ccdcab597707a1f61c7ae016a06b0b548da53a6f7ad716d56b072bedba0 |
| supabase/gotrue | sha256:1736a63078f5922b198c4cbe50f80ab9a2d3b54fe8b7b6cfb2e9dc5dbbc12c6b | sha256:1181bff5ba4ce440013a63cef9f4cf13024c432d705c9b1fbc9e5b949e852f48 |
| postgrest/postgrest | sha256:e5978740a590628f2114730bb942f35342ea70b8b7a86697a3df283c0caea109 | sha256:d27d1f33d8d1b1db61ee75282fe8286aa281b82671956d14d453bf150a1755d1 |

## SDK and regression evidence

- S2A: `S2A_SDK_METHODS_PASS`; pinned Supabase SDK 2.119.0; existing lock nodes unchanged; full and runtime npm audits report zero advisories; build passes.
- Offline QA: `PASS_DEPENDENCY_ADVISORY_GATE` from M-139; M-132/M-144A preflight and M-137 review retain BLOCKED state.
- Original OIDC security contracts: M-043 issuer, audience, nonce, subject and time; M-044 expired attempt / pinned issuer; M-046 authoritative directory role rather than email or token role; M-119 issuer/audience/nonce substitutions; M-138 verified identity-bound session digest; M-144A3-S1 token exchange and independent verification gates.
- M-143D2B teacher login scrypt, rotation and purpose-separated secure cookie; M-141 counselor session lifecycle, revocation and individual counselor browser E2E pass. Existing teacher/counselor authentication implementation is unchanged by S3G; academic-admin real-provider evidence is not a claim that teachers or counselors were moved to Supabase email login.
- M-131 default-OFF, scoped preview; M-142B counselor administration; M-143D3 clean teacher/report; M-144A3-S2B default-OFF and actual SDK synthetic Chromium steps all pass.
- Disposable PostgreSQL/PostgREST, pg16/pg17 migrations and concurrency, backup/restore, full offline QA and Vite build pass.

## Release boundary and remaining work

The rehearsal milestone is closed. This is not hosted provider validation, production cutover, a writer enablement authorization or proof of real-school-data migration. `productionReady=false` and `activateWriters=false` observed in final logs. No original repository push, hosted configuration changes, deployment or writer activation performed during S3G. Teacher/counselor authentication remains on existing paths; no email-login requirement introduced.

Any future hosted staging or release decision requires a separate explicit gate, isolated environment authorization, configuration review and rollback/recovery evidence. Keep the verified candidate SHA and run links immutable; subsequent executable changes require fresh regression.
