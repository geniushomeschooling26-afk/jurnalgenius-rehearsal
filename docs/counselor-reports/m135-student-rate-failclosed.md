# M-135 — Strict fail-closed rate limiting for staff student operations

**Status: VERIFIED DISPOSABLE/SYNTHETIC TECHNICAL PASS; staging/Production BLOCKED.**

[GitHub Actions #43152984621](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43152984621), exact tested commit `23cb37060624126ecb19abe0314d10b7e8719568`: **all 3 jobs SUCCESS** — **6/6** M-135 focused contracts, **271/271** full offline QA, **127-module** Vite build, one Vercel function, **9/9** real synthetic Chromium, **3/3** M-135 actual PostgreSQL/PostgREST counter/security tests, M-134 **6/6**, M-130 **3/3**, M-109/M-122–129 and earlier regressions PASS; Docker cleanup reported.

## Scope and decision

The candidate-only M-125 CREATE, M-127 UPDATE/STATUS, M-128 DETAIL and M-129 LIST adapters now each call the actual `enforceRateLimit` with `failClosed:true`. All five operation scopes preserve their existing limit/window settings. Without an affirmative boolean decision, no data RPC is attempted. Missing or malformed successful responses, non-2xx, invalid JSON, timeout or transport outage return HTTP 503 and degraded header. Explicit quota denial remains a single 429 and `Retry-After`. An allowed rate response is not data authorization: staff session, source-student/category scope, CAS and audit remain enforced by separate restricted database transactions. M-130 atomic student bootstrap already had strict limiter and is unchanged.

## Observed evidence

| Area | Observed |
| --- | --- |
| Offline focused M-135 | **6/6 PASS**, actual handlers with default limiter (not a stub), including invalid response matrix, timeout, 429, successful limiter then DB denial and default-OFF checks |
| Full offline QA | **271/271 PASS**, zero failures/skips |
| Real disposable PostgreSQL/PostgREST M-135 | **3/3 PASS**: real rate-counter increments and scoped GET/list, fixed synthetic quota exhaustion for five operations, malformed/outage injected before actual DB source, unchanged students/gates/audits |
| Chromium HTTPS | **9/9 PASS**, default-OFF and synthetic Preview regressions |
| Build/function budget | **127 modules PASS**, one function |
| Earlier Docker phases | M-134 6/6; M-130 3/3; M-109/M-122–129 and prior regressions PASS |
| Cleanup | Disposable Docker network/containers removed or reported |

See [GitHub Actions #43152984621](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43152984621) for exact tested SHA `23cb37060624126ecb19abe0314d10b7e8719568`.

## Explicit security and release boundaries

- The real PostgREST tests run only on the ephemeral M-077 network; no school database, real IdP or hosted ingress touched. The current `rateLimit.js` derives IP from `x-real-ip` or the first `x-forwarded-for` value and defaults its HMAC key if the relevant environment secret is absent. **Trusted proxy chain, client-spoofing protection, explicit server key configuration, distributed quotas and ingress failure cases remain outstanding hosted security work.** M-135 does not claim those are secure.
- M-132 retains eight P0 blockers. RATE_LIMIT_CONTRACT is `source_remediated_hosted_pending`, not fully closed. Four source-remediated/hosted-pending, three source-observed and one hosted-unverified. `npm run audit:staging` remains PASS_REVIEW_ONLY/BLOCKED; `node scripts/m132-staging-readiness.mjs --require-ready` exits 2.
- PR #3 Open/Draft, writer M-095 0/10 and archive M-090 0/14. Flags stay default-OFF; `stagingReady=false`, `productionReady=false`, `activateWriters=false`. No migrations, school DB/credentials, reports or active hosted app changed. Preserve approved parent PDF/XLSX and counselor-submitted report automatic inclusion in parent draft.

## Next — M-136

Design an independent deny-first maintenance barrier against legacy student writers, with an explicit safe rollback preventing unintended direct POST/PATCH when Preview flags are disabled. Rehearse on isolated fixtures and keep all release gates blocked until separately approved. No actual deployment is authorized.
