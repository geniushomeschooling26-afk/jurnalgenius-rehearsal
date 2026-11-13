# M-129 — Scoped staff student list with bounded UUID keyset pagination

> **Status: VERIFIED DOCKER-ONLY TECHNICAL PASS.** [Actions run #42780493998](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42780493998), tested source `23d3a6b8414017c86bc09780bd96e5f1bb25e089`: dedicated 8/8 offline, full 235/235, Vite build PASS, M-129 5/5 real Docker and earlier regressions PASS. All SQL is strictly disposable; do not install in hosted Supabase. Do not set any school Preview/Production flags. PR #3 remains Draft; M-095 0/10 and M-090 0/14 release approvals remain false.

## Verified GitHub Actions checkpoint — 10 November 2026

Both jobs **SUCCESS** on exact tested SHA `23d3a6b8414017c86bc09780bd96e5f1bb25e089`. Data and credentials were synthetic in isolated Docker, not hosted Supabase.

| Evidence | Observed result |
| --- | --- |
| M-129 focused contracts | **8/8 PASS** |
| Full `npm run qa:offline` | **235/235 PASS**, 0 fail/skip |
| `npm run build` | **PASS**, Vite 5.4.21, 123 modules |
| M-129 Docker | **5/5 PASS** |
| M-128 / M-127 / M-126 / M-109 Docker | **5/5 / 4/4 / 6/6 / 5/5 PASS** |
| M-125 / M-124 / M-123 / M-122 Docker | **5/5 / 6/6 / 5/5 / 5/5 PASS** |
| Earlier phases / cleanup | PASS / reported |

The Docker suite verified only managed synthetic students appear, ordered UUID keyset/cursor and terminal-page semantics, one row's CAS revision feeding an M-126 mutation, stale CAS rejection, and an observed A student row/gate lock blocking the concurrent A writer **without blocking** a B writer.

**Historical fixes:** [Run #42780003534](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42780003534) caught M-061 inventory labeling for new adapter and one test attempting raw scope `SELECT`, which M-105 deliberately forbids. Later a malformed source-contract regex caused a focused test syntax error in [#42780146438](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42780146438). The M-061 inventory now explicitly audits this as a **read-only PostgREST RPC** and M-129 contract forbids raw source calls. The test-only helper `m129_test_set_b_scope` can toggle **only the fixed synthetic admin/B grant**, is callable by service role only in disposable Docker, and is **not** a real migration or application route. The final run above verifies it denies anon and leaves service-role raw scope table access blocked.

## Design and user-visible contract

M-128 provides one exact student GET + CAS `expectedRevision` with staff/row scope. M-129 adds a **separate, default-OFF collection GET** so an academic administrator can navigate only students they explicitly manage. It deliberately does not implement global search, total counts, category-wide enumeration, or unlimited paging.

- `GET /api/admin/students?limit=20` — first page; required canonical decimal limit **1–50**, no leading zero.
- `GET /api/admin/students?limit=20&cursor=<lowercase UUID>` — subsequent page. Exact field order and no other query filters/parameters/encoded aliases. The cursor is the last emitted student UUID, **not** a database offset or a browser-selected staff ID.
- Response `{success:true,source:'supabase',students:[{id,code,name,level,category,isActive,expectedRevision}],hasMore,nextCursor,databaseDurationMs}`. The keyset is ordered on immutable unique student UUID, not mutable name/category. `nextCursor` is null on terminal pages. No global total count, staff identity, session digest or epoch in browser response. The per-row revision can be refreshed with M-128 detail GET before submitting M-127 UPDATE/STATUS.
- Pagination does not claim a snapshot across multiple HTTP requests; revocations and updates can change eligibility between pages. When an in-flight grant disappears during one page, the entire page fails closed; it is not silently replaced with a later student.

## New M-129 code, deliberately default OFF

- `tests/fixtures/m129-student-scoped-keyset-list.sql`: synthetic Docker-only PostgreSQL RPC. Nonlogin non-BYPASSRLS `m124_student_owner` owns private SECURITY DEFINER. Public PostgREST wrapper is SECURITY INVOKER and **service_role EXECUTE only**; anon/authenticated denied. The function locks active staff session and role, and global epoch. Candidate discovery is bounded to `limit+1`, exactly within the actor's **per-student manage scope AND current-category manage grant**; then every emitted student scope, gate, source and category grant is **rechecked with row locks** in M-126-compatible order. Returns records and CAS revision in the same transaction. No new table writer grants, global source-table locks or archives.
- `server/api/_lib/staffStudentListM129.js`: requires independently `JG_STAFF_STUDENT_LIST_MODE=preview`, existing `JG_STAFF_STUDENT_CUTOVER=preview`, exact configured Preview DB URL, `VERCEL_ENV=preview`, `JG_STAFF_OIDC_MODE=preview`, same HTTPS origin, opaque staff cookie and server-derived CSRF. Rejects forged actor/scope IDs, GET bodies, malformed cursor, filters, stale/unknown DB reply and degraded limiter. Calls **one** scoped RPC with server-derived session hash and `p_hold_ms=0`.
- `server/api/admin/students.js` routes only an explicitly opted-in GET to M-129; POST remains M-125's separately guarded CREATE. Detail GET remains M-128 and PATCH remains M-127 under their separate flags. Other student route guards include the M-129 flag so an invalid list mode can never be interpreted as permission for a legacy shared-password route. No flags are set in this repository or hosted environments.
- Accepted parent PDF/XLSX design and counselor submitted-to-parent-draft auto-inclusion are unchanged.

## Verification requirements (fulfilled on the exact tested Actions SHA above)

- Offline source/mock `tests/m129-staff-student-list.test.mjs` (**8 tests**) verifies independently default-OFF flags, exact URL/query, bodyless GET, private cookie/CSRF/origin, bound limit/cursor, forged/paginated/unsorted DB DTO rejection, no metadata leaks, source wiring, SQL privilege and unchanged release flags.
- Docker/PostgREST HTTP `tests/m129-staff-student-list-postgrest.test.mjs` (**5 tests**) verifies anon/stale/auditor denial, real A/B scoped ordered pages and terminal cursor, temporary B scope downgrade and guaranteed restoration, list-to-M-126 CAS conflict behavior, observed gate `FOR SHARE` lock blocking A writer while B writer progresses, and unchanged synthetic 13 draft archives.
- Runner `scripts/m077-local-postgrest-smoke.ps1` installs M-129 SQL **after M-128 and before M-122** session/grant revocations, on the already restricted PostgREST backend in an isolated Docker network, and destroys the temporary containers/network.
- Target: **235/235** offline, Vite build PASS, M-129 Docker **5/5**, prior M-128 **5/5**, M-127 **4/4**, M-126 **6/6**, M-125 **5/5**, M-124 **6/6**, M-123 **5/5**, M-122 **5/5**, M-109 **5/5**. These requirements were **observed PASS on the exact Actions tested SHA above**; this remains a Docker-only milestone, not hosted rollout approval.
- Previous baseline before M-129: M-128 at `6a5775549f5e80e27c265c0ddbeb450ab7e5ca5a`, [GitHub Actions #42767783072](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42767783072): 227/227 offline, M-128 Docker 5/5 and all previous regression gates.

## Release blockers

School permissions for global categories, exact per-student grants, real external OIDC, browser UI, the active legacy writer paths, hosted Preview migration design and school approval remain **unverified**. Never deploy test SQL or set M-125/127/128/129 Preview flags without separately authorized migration, real IdP and rollback assessment. PR #3 remains **OPEN/DRAFT**, Production **BLOCKED**, M-095 **0/10** and M-090 **0/14**; do not merge or publish reports.

## Disposable verification

```powershell
git rev-parse HEAD
node --test tests/m129-staff-student-list.test.mjs
npm run qa:offline
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```
