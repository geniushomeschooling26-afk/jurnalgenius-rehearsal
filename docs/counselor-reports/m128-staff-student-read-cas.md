# M-128 — Staff student GET + trustworthy CAS revision (Docker-only candidate)

> **Status: M-128 DOCKER-ONLY TECHNICAL PASS.** [GitHub Actions run #42767783072](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42767783072), tested SHA `6a5775549f5e80e27c265c0ddbeb450ab7e5ca5a`: focused 8/8 offline, full 227/227 offline, build PASS, M-128 5/5 Docker and all previous regressions PASS. No SQL deployment to school or hosted Preview/Production, no feature flag enabled. PR #3 remains Draft, M-095 writer gates 0/10 and M-090 archive gates 0/14 false.

## Verified technical checkpoint — 10 November 2026

Both GitHub Actions jobs completed **SUCCESS** for the tested implementation commit `6a5775549f5e80e27c265c0ddbeb450ab7e5ca5a` on `feat/counselor-report-foundation`. The runner used synthetic internal Docker/Postgres/PostgREST and no hosted Supabase credentials.

| Proof | Observed result |
| --- | --- |
| `node --test tests/m128-staff-student-read.test.mjs` | **8/8 PASS** |
| `npm run qa:offline` | **227/227 PASS**, 0 fail/skip |
| `npm run build` | **PASS**, Vite v5.4.21, 123 modules |
| M-128 real PostgREST test | **5/5 PASS** |
| M-127 / M-126 / M-109 Docker | **4/4 / 6/6 / 5/5 PASS** |
| M-125 / M-124 / M-123 / M-122 Docker | **5/5 / 6/6 / 5/5 / 5/5 PASS** |
| Earlier phases / cleanup | PASS / logged |

Critical concurrent proofs from the log: M-128 genuine `FOR SHARE` gate lock held by reader blocked the same student's M-126 STATUS writer; M-128 GET behind a held M-126 UPDATE returned the **new student row and incremented gate revision**. A separate student's mutation remained unblocked. This is a Docker-only proof, **not permission to install the SQL or enable Preview**.

## Why a separate milestone

M-127 proved the default-OFF student UPDATE/STATUS adapter in disposable Docker using the M-126 transaction RPC. However, staff Preview had no safe detail GET returning the exact gate revision expected by CAS. A UI cannot safely derive a student's M-059 write gate from an ordinary student-table read or a separately executed REST request. The old shared-admin direct student reads must not silently replace per-staff authorization.

M-128 introduces:

1. `tests/fixtures/m128-student-scoped-read-cas.sql`: **strictly Docker-only** SQL. Nonlogin, non-superuser, non-BYPASSRLS `m124_student_owner` owns a SECURITY DEFINER read. A service-role-only SECURITY INVOKER public wrapper calls it; anonymous and authenticated roles cannot invoke it. It uses the **same actual lock order** as the M-126 writer: revocable staff session + role epoch + exact student manage scope (`FOR SHARE`), global master epoch (`FOR SHARE`), student M-059 gate (`FOR SHARE`), exact source row (`FOR SHARE`), and old/current category manage grant (`FOR SHARE`). The student DTO and `gateRevision` are returned in **one PostgreSQL transaction**, with no student or audit mutation. No broad source-table locks, privilege widening for service role, or archived report writes.
2. `server/api/_lib/staffStudentReadM128.js`: independent, **default-OFF** `JG_STAFF_STUDENT_READ_MODE=preview` candidate. Existing `JG_STAFF_STUDENT_CUTOVER=preview`, exact Preview env and pinned DB URL, origin, opaque staff cookie, derived CSRF, non-degraded limiter and exact GET route are still required. Any nonempty typo enters fail-closed Preview guard. Only `GET /api/admin/students/:id` may call one `rpc/m128_scoped_student_read` with server-derived session digest and `p_hold_ms=0`. No GET body, query filters, or user-supplied actor/session/gate. The route responds with `{success:true,source:'supabase',student,expectedRevision,databaseDurationMs}`; it never exposes `actorId`, `masterEpoch`, session digest or DB metadata. `expectedRevision` is a trusted CAS snapshot for a **future** authorized editing workflow, not proof that a browser UI is ready.
3. Existing collection GET remains blocked under Staff Preview (no broad student list). Under default-off legacy mode, the detail GET remains **405**, and active legacy student PATCH is unchanged. With M-125 Preview but no M-128 opt-in, detail GET remains fail-closed. M-127 PATCH remains independently gated and does not become active due to M-128. No existing parent PDF/XLSX or counselor auto-inclusion rules changed.

## Verification requirements (fulfilled on the exact tested Actions SHA above)

- `tests/m128-staff-student-read.test.mjs`: **8 offline tests** for flags, route exactness, cookie/CSRF/origin, strict DTO and CAS, denial/unknown DB responses, SQL privilege and locking invariants, M-125/M-127 legacy behavior, source writer + archive approvals.
- `tests/m128-staff-student-read-postgrest.test.mjs`: **5 Docker HTTP tests** using synthetic students A/B. Unauthorized/anon denied; source-backed HTTP GET returns the current M-059 revision with zero mutation/audit; negative browser conditions; reader holding an actual gate `FOR SHARE` lock blocks same-student M-126 writer but not another student; reader behind held M-126 UPDATE sees the **post-mutation source row and post-update gate revision**, not a torn snapshot. The real lock probe is test-only, never a Production route.
- Runner executes M-128 **after M-127 and before M-122**, using disposable PostgreSQL 16/PostgREST 12.2.8 and no Supabase/Vercel secrets. Verified offline count **227/227**; M-128 Docker **5/5**, plus M-109 5/5, M-126 6/6, M-127 4/4, M-125 5/5, M-124 6/6, M-123 5/5, M-122 5/5; build and cleanup must pass.
- Earlier M-127 validated commit `d5dcc4ae6d306802f40d4cb2179c8c4048f0c57a`, [Actions #42622159299](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42622159299), was the previous milestone baseline; the M-128 verification above supersedes it.

## Formal release blockers

- No school Supabase migration or permissions granted; fixture-only SQL is not deployable as written.
- Staff management UI lacks a formally approved, scoped list/browser workflow. This M-128 detail read is not a school-backed login/IdP or staged end-to-end proof.
- Legacy direct student writers and other source writers require separate coordination and review; M-058's broad lock is not a Production fix.
- **M-095 0/10, M-090 0/14, PR #3 Draft, Production BLOCKED**. No merge or feature switch activation.
- Counselor **submitted** is automatically included in parent draft, without an additional independent approval. Approved PDF/XLSX layout remains untouched.

## Reproduce on a disposable local Docker checkout

```powershell
git rev-parse HEAD
node --test tests/m128-staff-student-read.test.mjs
npm run qa:offline
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```
