# M-136 — Deny-first student maintenance barrier and rollback rehearsal

**Status: VERIFIED DISPOSABLE/SYNTHETIC TECHNICAL PASS; staging/Production BLOCKED.** [GitHub Actions #43165172509](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43165172509), exact tested commit `502f5f29e3aed220ce886298b89f018b5d430c4e`: **all 3 jobs SUCCESS** — M-136 focused **6/6**, full offline **277/277**, Vite **127 modules**, one Vercel function, real synthetic Chromium **9/9**, actual M-136 PostgreSQL/PostgREST **3/3**, M-135 **3/3**, M-134 **6/6**, M-130 **3/3**, M-109/M-122–129 and all earlier regressions PASS; disposable cleanup reported. PR #3 Draft; M-095 0/10; M-090 0/14. No hosted database, deployment, flag or credentials changed.

## Design and compatibility

Student master POST/PATCH/STATUS routes in the consolidated application no longer fall through to shared-admin writes, even when every Preview flag is absent. The independent server-only `JG_STAFF_STUDENT_WRITE_BARRIER=preview` plus Preview Vercel/OIDC/cutover/mutation modes permits ONLY the existing individually scoped M-125/M-127 adapter. Absent, empty, invalid, maintenance or inconsistent settings deny 503 before auth/rate/data transport. There is no legacy write mode. Old legacy helper exports remain but always throw 503; raw student POST/PATCH code removed. Legacy list GET remains unchanged only when all student routing flags and barrier are absent; an explicit barrier setting enters guarded read routing. Do not deploy this branch without approval: default-denied student writes deliberately change legacy compatibility.

## Disposable database layer

`tests/fixtures/m136-student-write-maintenance.sql` installs an independent private singleton control row default false, with restricted NOLOGIN/NOBYPASSRLS owner and statement-level ALWAYS trigger for INSERT/UPDATE/DELETE/TRUNCATE on students. The trigger checks the control row FOR SHARE within the source transaction, retaining its lock until commit/rollback. A closing operator update waits for admitted mutations; subsequent DML denies with 55000. Missing row denies. No broad source SHARE lock in runtime, no new grants to source tables, no source audit rewriting. Trigger installation requires DDL lock; no installation authorized outside disposable DB. Separate `tests/fixtures/m136-student-maintenance-test-controls.sql` contains synthetic control and race helpers; never copy them to hosted. Existing M-097 raw service-role denial remains in force. Database owner/superuser or older unguarded deployment privileges remain hosted acceptance issues. No claim that an uninstalled DB guard protects hosted data.

## Deny-first rollback procedure (rehearsal only)

1. Close isolated ingress and set independent HTTP barrier to maintenance, before removing any candidate flag.
2. Close database control through a separately authorized operator; wait for in-flight admitted transactions and verify closure. Block old deployment ingress, revoke pilot sessions and drain outstanding requests.
3. Verify denied create/update/status and raw DML, capture source/gate/audit/archive evidence, preserve audit records. Roll back compatible app version only while ingress and DB barrier remain closed.
4. Do not restore broad grants, remove trigger, unset flags as rollback, or deploy historical fixture/test controls. Reopen only through new explicit approval and independently verified migrations/privileges.

M-136 is source and disposable rehearsal, not a hosted pilot. M-132 ROLLBACK_LEGACY_FALLTHROUGH is source-remediated/hosted-pending; five of eight findings have source remediation, remaining migration/privilege and legacy source/archive plus hosted acceptance block release. Approved PDF/XLSX and automatic inclusion of submitted counselor report into parent draft unchanged.

## Verification plan and observed result

Six focused Node tests: actual consolidated route defaults, barrier modes, partial rollback/Production, strict rate/independent identity, retired helpers and legacy GET behavior, SQL/manifest isolation. Full offline 277/277, Chromium 9/9, build and function budget. Three new real PostgREST tests: initial closed gate denies actual CREATE/UPDATE/STATUS and direct DML without source/audit changes; open controlled source writes then close; actual in-flight guarded writer holds gate and close waits, after close subsequent mutations fail. All previous disposable regression phases must pass on exact SHA. No hosted authorization.

Initial [Actions #43164775972](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43164775972) stopped offline at the historical M-126 assertion requiring two legacy PATCH calls. M-136 deliberately retires these writes. The source-wiring assertion was updated to enforce no raw PATCH/POST and the new barrier; transactional SQL, scope/CAS and audit tests retained. A fresh exact-SHA verification is required.

[Actions #43165031522](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43165031522) passed all six focused M-136 tests; full QA reached 276/277 because the historical M-124 contract still required the removed pre-check/POST legacy race. Updated that source assertion to require retirement and the guarded candidate route; retained all M-124 reservation, concurrency, privilege and release tests. The first M-136 Docker run already verified 3/3 real maintenance tests. Final evidence must use the new exact tested SHA.

## Final exact-SHA evidence

[GitHub Actions #43165172509](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43165172509), exact tested commit `502f5f29e3aed220ce886298b89f018b5d430c4e`: **all 3 jobs SUCCESS** — M-136 focused **6/6**, full offline **277/277**, Vite **127 modules**, one Vercel function, real synthetic Chromium **9/9**, actual M-136 PostgreSQL/PostgREST **3/3**, M-135 **3/3**, M-134 **6/6**, M-130 **3/3**, M-109/M-122–129 and all earlier regressions PASS; disposable cleanup reported.

The final run confirms all six focused Node contracts, full 277/277 QA, Chromium 9/9, and all three real database maintenance tests. The transaction drain test observed the actual held gate lock and proved the operator close waited for commit; post-close writes rolled back with no new source/gate/audit mutations. Historical assertion failures above were corrected without restoring the unsafe legacy source code or weakening prior SQL tests. No hosted ingress, school data, operator privileges or migration reviewed/installed.

**Dependency note:** final npm install log reports 8 vulnerabilities (1 low, 2 moderate, 5 high). Untriaged; this milestone does not fix or classify them. Do not run a blind forced audit fix. M-137 must include dependency assessment alongside migration/privilege review; hosted deployment remains blocked.
