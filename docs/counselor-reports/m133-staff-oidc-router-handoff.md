# M-133 — Consolidated OIDC router and individual staff handoff

**Status: VERIFIED SYNTHETIC TECHNICAL PASS.** [Actions #43150317514](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43150317514) on exact tested source `f8ebf592aae53a2fb150a8f17352d1cb5dc529f9`: **M-133 6/6**, full offline **260/260**, Vite **127 modules**, function budget **1 entrypoint**, Chromium **9/9** (M-131 8/8 + M-133 1/1). Docker: **PASS — M-109/M-122–130 and earlier security regressions; disposable cleanup reported**. No hosted flag, school credentials, migration, data or Production changes. PR #3 Draft, M-095 0/10, M-090 0/14, Production BLOCKED.

M-132 found missing OIDC router registrations and callback to shared-admin UI. M-133 registers OIDC start/callback/logout, logout bootstrap and master bootstrap alongside student bootstrap under existing `api/index.js` and `server/api/router.js`. No additional Vercel direct function. Exact protected paths must match original raw request URL; direct rewritten index, query route aliases, trailing slash, malformed percent encoding, duplicate callback keys and user-selected redirect are denied. Callback still uses existing state/binding, single-use attempt, PKCE, signed RS256 JWT, pinned issuer/JWKS and directory verification. Fixed successful landing is `/staff-preview/students`, not shared-admin. No claim that hosted Vercel preserves original path: actual approved ingress validation remains required, and unsupported rewriting fails closed.

A new independently gated client setting `VITE_JG_STAFF_OIDC_UI_MODE=preview` works only with `VITE_JG_STAFF_STUDENT_UI_MODE=preview`. The standalone UI includes same-origin login link and logout. Login uses top-level navigation; no browser-selected callback. Logout obtains fresh proof from `GET /api/admin/staff-oidc/logout-bootstrap` (same-origin, non-navigate, header, bodyless, strict limiter, active revocable staff session, no unrelated master grant). HMAC purpose `jurnalgenius:staff-session:logout-csrf:v1:` is distinct from data-operation CSRF. POST logout accepts this token only, revokes session before success, clears cookie; if revocation fails the browser hides cached rows and displays uncertainty. No credential stored by UI. Historical M-117/M-118/M-120 tests updated for intentional new fixed landing and logout-purpose contract; master CSRF explicitly rejected for logout.

M-132 manifest retains all eight staging blockers, marking OIDC_ROUTER and OIDC_HANDOFF `source_remediated_hosted_pending`: source wiring/UX changed, actual hosted ingress and real IdP acceptance still pending. Five other source blockers plus unverified hosted acceptance remain. No changes to student-specific bootstrap grant coupling (M-134), four data rate limit contracts (M-135), legacy maintenance barrier, migration/privilege or archive approvals. No fixture deployment. Keep counselor submitted automatically entering parent draft and approved PDF/XLSX layout.

## Verification plan and observed results

- Six M-133 Node tests including actual consolidated handler over process-local synthetic RPC responses and signed RSA IdP token: router default-off, malformed paths/queries, one-use callback, fixed handoff, logout domain isolation, stale/no session/rate failure and client no retry; no real network.
- Existing M-131 Chromium 8/8 plus M-133 Chromium 1/1 (synthetic provider served on a distinct HTTPS loopback origin, real login redirect and logout cookie). Existing M-131 fixture remains test-only, no hosted IdP or real PostgREST for browser.
- Full offline target 260/260; Vite build, function budget smoke, previous M-077 Docker security regressions. Require exact-SHA Actions results before claiming PASS.

Production remains BLOCKED. Hosted validation needs owner authorization, independently reviewed origin/IdP and migrations, deny-first rollback and all outstanding M-132 blockers.

### Initial browser verification finding

Run [#43150111205](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43150111205) passed 260/260 offline and the eight existing Chromium tests, but the new M-133 test failed with `ERR_NAME_NOT_RESOLVED` during navigation to a synthetic external hostname. Playwright did not intercept the second request in the redirect chain. The fixture now starts a second HTTPS listener on `127.0.0.2:4174` and checks that the staff cookie is not sent to the provider origin; no application guard or real provider config was changed. A new exact-SHA CI run is required.

### Exact-SHA evidence

[Actions #43150317514](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43150317514) on exact tested source `f8ebf592aae53a2fb150a8f17352d1cb5dc529f9`: **M-133 6/6**, full offline **260/260**, Vite **127 modules**, function budget **1 entrypoint**, Chromium **9/9** (M-131 8/8 + M-133 1/1). Docker: **PASS — M-109/M-122–130 and earlier security regressions; disposable cleanup reported**.

The previous browser DNS failure is preserved above. All proof is local synthetic or disposable Docker; the real provider and Vercel ingress remain unverified. No approval or source migration.
