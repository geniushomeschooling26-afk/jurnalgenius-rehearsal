# M-132 — Staging readiness and security review (review only)

**Status: VERIFIED PASS_REVIEW_ONLY; staging/Production BLOCKED.** [Actions #43146773326](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43146773326), tested SHA `642728c931014088014ca1ea0924f014cb2b2cbc`: **6/6 M-132 audit contracts**, **254/254 offline**, **126-module Vite build**, **8/8 synthetic Chromium HTTPS** (1 default-OFF + 7 CI-only Preview). Docker regression: **PASS — all prior M-109/M-122–130 phases and disposable cleanup reported**. No hosted access, flag activation, credential change, live database query, schema migration, deployment, or report issuance is authorized by this milestone. PR #3 remains Open/Draft. M-095 **0/10** writer approvals, M-090 **0/14** archive approvals. Technical baseline: M-131 [Actions #42825970408](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42825970408), exact SHA `28f02f89132b3a35e8bae18a517a5bac617cd484`: offline 248/248, Chromium 8/8, build 126 modules, M-130 Docker 3/3 and all earlier regressions. Browser used real Chromium and real Node handlers with an in-memory simulator; SQL was verified separately in Docker.

## Source audit, prioritized findings and evidence

All eight are P0 blockers for a hosted student pilot, seven observed in source and one missing hosted acceptance. A finding is not an assertion that a deployed school system has been compromised.

| ID | Observed evidence and risk | Required resolution / acceptance |
| --- | --- | --- |
| OIDC_ROUTER | `vercel.json` rewrites API traffic through `api/index`; `server/api/router.js` registers student bootstrap, but not OIDC start/callback/logout or master bootstrap. Wrapper files exist under `server/api/admin`. Direct handler tests do not prove actual ingress. | Register guarded routes within the existing consolidated router. Test routing, original request path, duplicate query, malformed encoding, headers and method under a real isolated Vercel ingress. Preserve function budget. |
| OIDC_HANDOFF | M-117 callback fixed destination `/admin` is shared-admin app; new student UI lives at `/staff-preview/students`. Logout uses master CSRF secret, not the student CSRF secret. | Design fixed allowlisted individual-staff landing, safe same-origin login/logout, no shared password fallback. Use a separately specified logout CSRF bootstrap/contract, no credential in URL. Verify successful session cookie and callback/return paths in real browser. |
| STUDENT_BOOTSTRAP_SCOPE | M-130 calls M-121. The fixture requires active session/role/epoch **and both global teacher and subject manage grants**. Student-only administrators therefore can be denied bootstrap even with legitimate student grant. | New atomic student-specific bootstrap checks staff/session/revocation and current role/epoch without unrelated global master grants. Student grant and category grant remain mandatory on every read/write transaction. Test student-only staff, auditor denial, stale epoch, no grants, concurrent revocation. |
| RATE_LIMIT_CONTRACT | M-118 strict limiter rejects absent/non-boolean allowed only when `failClosed:true`; M-125 and M-127/128/129 omit that option. Transport degradation is checked by adapters, but malformed successful RPC can pass without degradation. | Opt four adapters into strict limiter; use actual limiter implementation with synthetic RPC returning {}, null, arrays, invalid allowed and outage. Assert no data RPC. Review Vercel trusted proxy IP headers; no secret fallback in hosted security scope. |
| ROLLBACK_LEGACY_FALLTHROUGH | Student routes only enter guarded candidates when flags or mode header present; ordinary requests with all flags absent reach shared-admin authentication and legacy `adminStudents.js` direct POST/PATCH. | Independent deny/maintenance barrier before pilot, including old deployments and direct RPC permissions. Rollback cannot unset all flags and restore uncoordinated writes. Prove no fallback when sessions, flags, DB or deploy are inconsistent. |
| MIGRATION_AND_PRIVILEGES | M-045/047/121/124/126/128/129 SQL is fixture-only; current migration folder lacks candidate RPCs. M-129 contains a fixed synthetic scope test helper; other fixtures contain seed/race/hold behavior. | Design additive, scoped migrations independently of fixtures; verify dependencies, schema exposure, role membership, owner NOLOGIN/NOBYPASSRLS, fixed search_path, explicit grants/revokes, RLS and direct DML denial. No fixture copying, test helpers, synthetic seeds or p_hold_ms exposed in hosted API. Rehearse exact forward/reverse on separate disposable DB. |
| LEGACY_SOURCE_AND_ARCHIVE | M-061/M-095 list ten active writer surfaces; archive route still uses requireAcademicSession. M-095 and M-090 remain all false. | Pilot must not share a database with uncoordinated writers. Before school rollout close every bypass and prove coordinated locks, audit, scope, canonical digest and archive integrity. Preserve submitted counselor report automatically included in parent draft; no new approval step or PDF/XLSX redesign. |
| HOSTED_ACCEPTANCE | M-131 is not hosted school IdP, database RLS or Vercel ingress proof. M-046 sends public-client authorization code + PKCE request (no confidential-client secret exchange) and validates pinned issuer/JWKS. | Explicit owner approval for isolated synthetic project; select compatible IdP/client with PKCE S256, RS256, MFA and exact callback; verify client registration, JWKS rotation, token validation, revoked sessions, staff directory, server-only secrets and operational rollback. No real student data in pilot. |

## Staff authorization matrix for rehearsal

| Actor | Login / bootstrap | Student list/detail | Create / edit / status |
| --- | --- | --- | --- |
| Anonymous or stale/revoked session | Deny | Deny | Deny |
| Academic auditor | Deny student-management bootstrap | Deny management endpoints | Deny |
| Active academic admin, exact student manage + current category manage | Allow student bootstrap without requiring unrelated teacher/subject grants | Only explicit managed students, bounded cursor, current CAS | Existing student update/status with exact scope, CAS and same-transaction audit |
| Academic admin, category manage only | Allow identity bootstrap if authorized for student UI, no implicit row grants | No unrelated student rows | CREATE only through reviewed M-124/M-125 category reservation; no update/status on ungranted rows |
| Academic admin, revoked category or student grant | Identity proof alone conveys no row access | Deny that row or exclude from list | Deny transaction, no audit/source mutation |
| Legacy shared-admin session | Not a staff identity | No access to pilot management endpoints | Deny inside isolated pilot; do not infer school-wide legacy retirement |

The matrix is the **proposed acceptance contract** for future corrections, not a claim that M-130's current bootstrap satisfies all cases.

## Environment and migration readiness checklist

- Explicitly identify a separate staging project and prove it is not Production or a school data replica. The pinned Preview URL in source is not evidence of project identity or permission. Use only a minimal synthetic dataset and dedicated IdP test identities. No school credentials in CI, browser, issue or PR.
- Review existing candidate flags (OIDC, student cutover/list/read/mutation/UI bootstrap, build-time UI) and exact server origin; secrets server-only. Do not set any flag for this milestone. Keep existing student and master flags off. For an approved pilot, configure explicit deny-by-default ingress before enabling any candidate, and require compatible server/UI configuration.
- Review migration dependencies: directory and identity mapping, one-time OIDC attempt store, session store/auth epoch, per-student and category grants, master epoch/student gate, identity reservation and audit, guarded list/detail/write/CREATE wrappers. New student-specific bootstrap must not grant teacher/subject access. Validate catalog with reviewed metadata-only checks; no student-row reads. Existing `scripts/supabase-catalog-readonly-preflight.sql` is historical and not an authorization or sufficient proof for candidate schema.
- Verify least privilege: browser roles cannot access private staff/session/scope/audit tables or raw write RPCs. Restricted non-login owners, explicit RLS, bounded server wrappers, immutable audit; check effective grants and default ACLs, no broad table locks or legacy service-role bypasses. Store backup/recovery plan and schema/role diff. Run security advisors only after explicit environment approval.
- Operational acceptance: evidence of synthetic IdP login and logout, stale/expired sessions, JWKS rotation fail-closed, mobile/keyboard, concurrency and CAS, raw DML denials, logs with redaction, recovery and designated incident contacts. Require explicit written owner/security/staging operator approvals scoped to environment, SHA, actions and window.

## Proposed rollout stages — no deployment authorization

1. **P0 / source corrections:** fix router/handoff, student-specific bootstrap and strict limiter with focused tests; keep defaults off.
2. **P1 / disposable rehearsal:** build reviewed migration proposal and independent maintenance barrier; prove forward/rollback and no legacy raw write or broad grant fallback. Test all scope/role cases and existing M-095/M-090 gates.
3. **P2 / isolated synthetic hosted read-only pilot:** only after explicit approval, with separately verified staging identity, synthetic records, real compatible IdP, exact origins/callback and monitored audit. Start with no writes, ensure failure remains deny-by-default. M-130 currently requires mutation mode preview, so a read-only pilot requires a reviewed separate read-only UI/bootstrap design; **do not enable current write-capable configuration** to simulate a read-only pilot.
4. **P3 / controlled writes:** new approval and evidence for scope, rate, CAS, audit, rollback, and active writer isolation. Production and official parent reporting remain separate blocked releases.

## Deny-first rollback

Trigger on authorization anomaly, wrong project/origin, missing migration, role/scope leak, invalid rate reply, unexpected audit gap, data conflict, or rollback failure. Stop pilot ingress and prevent writes using a separately verified deny/maintenance barrier before any application/flag rollback. Revoke pilot sessions and block new logins; drain in-flight database transactions. Compare audit/gate/source evidence against snapshot. Roll back only compatible additive changes with reviewed operator scripts and backups, preserving immutable audits and never broadening grants. Verify deny-by-default, no raw DML and archive integrity; reopen only on new approval. **Never unset all flags as rollback**: doing so can restore shared-admin direct POST/PATCH. Do not drop audit history, copy Docker SQL to school, restore legacy raw DML, or issue parent reports.

## Machine-readable review

`tests/fixtures/m132-staging-readiness-review.json` records the eight blockers, evidence, acceptance, approvals (all null) and stages. `scripts/m132-staging-readiness.mjs` reads source and manifests only, no network or environment credentials. It fails on review drift (changed source assumptions must be re-audited), reports `PASS_REVIEW_ONLY` plus decision `BLOCKED` for an internally consistent review, and exits 2 when `--require-ready` is requested. This is **not** a deploy gate capable of granting permission.

```bash
npm run audit:staging
node scripts/m132-staging-readiness.mjs --require-ready  # expected exit 2
node --test tests/m132-staging-readiness.test.mjs
npm run qa:offline
npm run build
```

Observed M-132 focused contracts **6/6**, full offline **254/254**, Chromium **8/8**, build PASS on `642728c931014088014ca1ea0924f014cb2b2cbc`. Docker regression: **PASS — all prior M-109/M-122–130 phases and disposable cleanup reported**. See [Actions #43146773326](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43146773326). This evidence is source/synthetic review only and does not authorize staging. No change to source application runtime, migration files, live configuration, M-095/M-090 manifests or approved PDF/XLSX.
