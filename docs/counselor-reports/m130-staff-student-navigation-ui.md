# M-130 — Isolated Staff Student Navigation UI (default-OFF)

> **Status: VERIFIED DOCKER-ONLY TECHNICAL PASS.** [GitHub Actions run #42786767393](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42786767393), exact tested source `b5becb4fdf81ec175e3441b6ab99657fb195efc1`: focused 8/8, full 243/243 offline, Vite 126 modules, M-130 3/3 real PostgREST + all previous regressions PASS. **NOT hosted/real browser/IdP/Production approval.** The entire feature is dormant by default and MUST NOT be enabled on a school deployment or hosted Preview without separate written authorization. PR #3 stays Draft. M-095 writer approvals **0/10**, M-090 archive approvals **0/14**. No SQL migration is installed and no live school data or OIDC IdP is accessed during this milestone.

## Verified technical checkpoint — 10 November 2026

Both [GitHub Actions jobs](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42786767393) **SUCCESS** on exact tested commit `b5becb4fdf81ec175e3441b6ab99657fb195efc1`, with disposable PostgreSQL/PostgREST and synthetic staff/student data.

| Proof | Observed |
| --- | --- |
| M-130 focused offline contracts | **8/8 PASS** |
| Full `npm run qa:offline` | **243/243 PASS**, 0 fail/skip |
| Vite build | **PASS**, 126 modules transformed |
| M-130 real browser-shaped API bridge | **3/3 PASS** |
| M-129 / M-128 / M-127 / M-126 / M-109 Docker | **5/5 / 5/5 / 4/4 / 6/6 / 5/5 PASS** |
| M-125 / M-124 / M-123 / M-122 Docker | **5/5 / 6/6 / 5/5 / 5/5 PASS** |
| Earlier phases / Docker cleanup | PASS / reported |

The Docker suite exercised the **actual Node browser adapter**, same-origin GET without forbidden `Origin`, atomic server-side M-121 staff identity+CSRF bootstrap, M-129 scoped list, M-128 source/CAS detail, M-127 update/status through M-126 transaction, stale CAS rejection, invalid session/mode and denied raw source-scope table reads. This **does not render the React component inside a real browser** or validate a school IdP; those are separate release prerequisites.

Historical first [Actions run #42786417237](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42786417237) failed because client UUID validation omitted one four-character group; corrected to canonical 8-4-4-4-12. [Run #42786526877](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42786526877) then passed full 243/243 and Docker 3/3. A final UI error-handling change ensures uncertain PATCH results are **not** incorrectly described as unchanged and an alert survives state refresh; the final `b5becb4fdf81ec175e3441b6ab99657fb195efc1` Actions run above verified the entire suite again.

## Decision: keep staff login isolated from shared-admin

The legacy `/admin` application relies on a shared-password admin session and contains active direct student-table API paths. It cannot serve as authorization proof for the individual-staff student Preview cutover. The M-130 UI therefore lives at **`/staff-preview/students`**, outside `AdminApp` / shared admin navigation. No legacy `adminStudentApi.js`, admin session hooks, raw Supabase REST or broad student GET are called by this new UI.

- Build-time UI switch: `VITE_JG_STAFF_STUDENT_UI_MODE=preview`. Unset/empty/typo shows **only a disabled page**, without data calls or OIDC requests. The build-time flag is *not a security gate*: server endpoints still require actual cookie/permissions/DB checks.
- Separate server bootstrap switch: `JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE=preview`, and all pre-existing `JG_STAFF_STUDENT_CUTOVER`, `JG_STAFF_STUDENT_LIST_MODE`, `JG_STAFF_STUDENT_READ_MODE`, `JG_STAFF_STUDENT_MUTATION_MODE` **must independently equal `preview`**. `VERCEL_ENV=preview`, OIDC Preview mode and matching HTTPS staff origin, pinned isolated database URL, server secret and staff CSRF secret also required. **None of these are enabled** or deployed as part of M-130.
- Dedicated `GET /api/admin/staff-student-bootstrap` implemented in `server/api/_lib/staffStudentBootstrapM130.js` and registered in `server/api/router.js`. It accepts exactly one bodyless, same-origin Fetch Metadata request with opaque staff cookie and `X-JG-Student-Mode: preview`; no browser-supplied role/actor/scope. It invokes existing Docker-only `rpc/m121_master_bootstrap_for_staff` for **atomic staff session/role/epoch verification**, derives a session-bound CSRF HMAC on the server, and returns only `{success:true,role:'academic_admin',csrfToken}`. Failed/degraded rate limiter is denied; no two-stage fallback to legacy authentication and no full session/DB metadata returned. This bootstrap does not grant any student scope by itself.
- Browser GET has no writable `Origin` header in modern browsers: M-128/M-129 GET authorization was corrected to accept **missing** Origin **only while** exact host, `Sec-Fetch-Site=same-origin`, non-navigation mode, staff Preview mode, opaque cookie, and a validated session-bound CSRF header are all required. A hostile Origin, incorrect host or cross-site fetch remains denied. M-127 PATCH retains its strict Origin requirement.

## UI flow and safeguards

The isolated `StaffStudentPreviewPage.jsx` and responsive `staffStudentPreview.css` provide:
1. **Scoped list**: M-129 keyset, at most 20 authorized rows per page (API maximum remains 50); next/previous use UUID cursors, no global count or unrestricted search.
2. **Detail**: selecting a student invokes fresh M-128 GET and returns a canonical source row with trusted `expectedRevision`.
3. **Editing**: a dedicated edit form with name/code/level/category/displayAll invokes M-127 PATCH with **only** the expected DTO and fresh M-128 CAS. Each mutation generates its audit request ID on the server and invokes the source-backed M-126 DB transaction. No automatic retry after 409 conflict or uncertain network failure.
4. **Status**: explicit two-step confirmation before M-127 STATUS PATCH, with the same CAS and authorization.
5. **Revalidation**: a fresh atomic CSRF bootstrap before *every* list, detail and mutation request, no token in URL/localStorage/sessionStorage, no client-selected actor/scope, no direct DB token. On authorization failure, cached rows/details are discarded. After successful mutation, fetch the actual current M-128 row and revision; do not assume `oldRevision+1`.

This does not constitute an end-to-end browser test with real staff IdP. URL routing is implemented for the build, but real hosted Preview activation, login flow, school grants and legacy writer bypass closure are separate security/operational work.

## Required technical proof

- `tests/m130-staff-student-ui.test.mjs`: **8** contract tests cover default OFF, exact atomic bootstrap, origin/cookie/rate failures, malformed DB proof, browser adapter bootstrap cadence, exact CAS request and no retry, isolated UI mounting, M-061 and release gates.
- `tests/m130-staff-student-ui-postgrest.test.mjs`: **3** real disposable Docker tests exercise the M-130 browser API via the real M-130 bootstrap, M-129 list, M-128 detail, M-127 update/status handlers and PostgreSQL/PostgREST M-121/M-126 transactions, including missing browser GET Origin, stale CAS, unauthorized session and unchanged report archives.
- `scripts/m077-local-postgrest-smoke.ps1`: runs M-130 **after M-129** and **before M-122**, with no school URL/credentials and cleanup of disposable containers/network.
- Target full QA: **243/243 offline**, Vite build PASS, M-130 Docker **3/3**; prior M-129 **5/5**, M-128 **5/5**, M-127 **4/4**, M-126 **6/6**, M-125 **5/5**, M-124 **6/6**, M-123 **5/5**, M-122 **5/5**, M-109 **5/5**. These targets were **verified PASS** on the exact tested commit above. This remains a disposable technical milestone only, not hosted browser/IdP approval.
- Previous proven baseline: M-129 [GitHub Actions #42780493998](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42780493998), tested SHA `23d3a6b8414017c86bc09780bd96e5f1bb25e089`: 235/235 offline, M-129 Docker 5/5 and earlier regressions.

## Release blockers (unchanged)

- The M-121/M-126/M-128/M-129 SQL implementations and test helpers remain **under `tests/fixtures` only**; they are not hosted school migrations and cannot be deployed without separate threat review and authorization.
- Real OIDC login/role and school-grant validation in hosted Preview, browser E2E including mobile/a11y, legacy writer cutover coordination, atomic rollback, audit and data retention review remain outstanding.
- Production and official reports stay blocked: PR **#3 Draft**, M-095 **0/10**, M-090 **0/14**, `productionReady=false`, `activateWriters=false`. Parent PDF/XLSX approved design remains unchanged. A counselor report with status **submitted** is automatically included in the parent's **draft**, with no new counselor verification step.

## Disposable reproduction

```powershell
git rev-parse HEAD
node --test tests/m130-staff-student-ui.test.mjs
npm run qa:offline
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```
