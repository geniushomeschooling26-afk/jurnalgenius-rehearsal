# M-134 — Student-specific atomic identity bootstrap

**Status: VERIFIED DISPOSABLE TECHNICAL PASS.** [Actions #43151886096](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43151886096), exact tested SHA `e449a7f96ec9344ed5533683f24ec76e14c3f608`: **M-134 focused 5/5**, full offline **265/265**, Vite build **127 modules**, one Vercel function, real synthetic Chromium **9/9**, M-134 Docker/PostgREST **6/6**, M-130 **3/3** and all prior M-109/M-122–129 phases PASS; disposable cleanup reported. **All three jobs SUCCESS.** Disposable fixture only; no hosted migration, flag activation, credentials, school DB access or Production approval. PR #3 Draft; M-095 0/10; M-090 0/14; Production BLOCKED.

## Decision and security boundary

M-130 previously used M-121 master bootstrap, which requires both teacher and subject global manage grants. M-134 replaces only the student bootstrap's server-side RPC with `m134_student_bootstrap_for_staff(text)`, leaving existing endpoint, default-OFF Preview gates, origin/Fetch Metadata, strict bootstrap limiter, browser contract and student CSRF derivation intact. M-121 master bootstrap is unchanged and still requires both global grants.

The new RPC validates an opaque session digest, active staff identity, current academic_admin role, issued role and authorization epoch, expiry and revocation in one PostgreSQL transaction with FOR SHARE OF t,s. It returns exactly actorId and role to the trusted Node handler. Browser receives only success, role and derived CSRF; neither actor ID, auth epoch nor source master epoch is exposed. Identity proof is NOT permission to read or modify student data: the existing M-129/M-128/M-126/M-124 transactions independently check current session, exact managed student/category grants and existing source/gate/CAS/audit rules. An active admin with no grants can obtain identity proof but sees an empty list and cannot read or change rows. Category-only create still follows M-124. Auditor, inactive, expired, revoked and stale-epoch sessions deny.

SQL candidate `tests/fixtures/m134-student-atomic-bootstrap.sql` uses existing restricted M-124 NOLOGIN/NOBYPASSRLS owner and lock-only RLS privileges; no new table grants, no source data reads/writes, no master grant join, no sleep/hold parameter, no fixture seed. Private SECURITY DEFINER plus public SECURITY INVOKER service-role-only adapter; anon/authenticated execute denied. Separate `tests/fixtures/m134-student-bootstrap-test-controls.sql` creates only fixed synthetic test actors and bounded race helpers; it is not part of a hosted migration. Preserve prior raw DML and private session/scope denials, approved PDF/XLSX layout and submitted counselor auto-inclusion in parent draft.

## Verification plan and observed result

- Five new offline contracts, updated historical M-130 source/mock assertions for intended exact new RPC shape, preserved previous M-133 logout purpose separation. Full offline observed 265/265 PASS.
- Six new real PostgREST tests after M-130 and before M-122: student-only actor fails master bootstrap but passes independent identity and exact list/detail/status CAS; no-grant actor gets zero rows and denied mutations; inactive/auditor/revoked/expired/unknown and anon/authenticated denied; removed category leaves identity valid but denies row; genuine session revoke and staff role changes wait for observed locked bootstrap; restored role cannot reactivate old sessions. Existing M-130 3/3 UI bridge uses the new SQL. Existing M-131/M-133 Chromium 9/9 uses updated in-memory RPC shape.
- Candidate installed after M-129, test controls only after M-130. M-122 original staff/grant tests remain unchanged. Thirteen existing synthetic archives unchanged; no school data. GitHub Actions runs all three jobs on exact source SHA.

M-132 retains eight P0 staging blockers, with STUDENT_BOOTSTRAP_SCOPE now source_remediated_hosted_pending along with M-133 OIDC_ROUTER/HANDOFF. Four other source-observed blockers and HOSTED_ACCEPTANCE remain. No hosted approval. Next M-135 strict fail-closed limiter on four student data adapters, then maintenance barrier and migration review.

`npm run audit:staging` remains PASS_REVIEW_ONLY/BLOCKED; `--require-ready` exits 2. Candidate SQL and test controls must never be copied to hosted databases; approved migration review and independent acceptance remain outstanding.

## Exact-SHA evidence

[Actions #43151886096](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43151886096), exact tested SHA `e449a7f96ec9344ed5533683f24ec76e14c3f608`: **M-134 focused 5/5**, full offline **265/265**, Vite build **127 modules**, one Vercel function, real synthetic Chromium **9/9**, M-134 Docker/PostgREST **6/6**, M-130 **3/3** and all prior M-109/M-122–129 phases PASS; disposable cleanup reported. **All three jobs SUCCESS.**

All six real M-134 tests passed on the first Actions run. The lock races observed actual session and staff row locks and verified revocation and role change ordering. No-grant and category-revoked cases proved that bootstrap alone grants no row access. The previous M-130 browser-shaped real PostgREST bridge passed against M-134. No hosted migration or school authorization is claimed.
