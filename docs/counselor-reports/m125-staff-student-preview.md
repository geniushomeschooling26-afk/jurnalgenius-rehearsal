# M-125 — Preview staff student CREATE bridge (default-off)

**9 November 2026 — M-125 VERIFIED PASS in disposable Docker (NOT a deployment approval).** The owner tested implementation commit `f5a771b1e34d49ac846a825fda6ca49bb040e879` in Windows PowerShell. Results: M-125 **8/8 offline PASS**, full QA **207/207 PASS** (0 fail, 0 skipped), Vite **PASS (123 modules)**, M-125 PostgREST **5/5 PASS**, M-124 **6/6 PASS**, M-123 **5/5 PASS**, M-122 **5/5 PASS**, all prior Docker phases PASS, and cleanup reported. This is a **local disposable test proof only**, not a real IdP or school staging/Production verification.

## Inventory and safety

M-095 `student_master` remains **P0, not production-approved**. Active source `server/api/_lib/adminStudents.js` still uses:

- CREATE: GET `assertNoDuplicate` then independent REST POST. Missing-row reservation is not protected by legacy APIs.
- UPDATE: independent GET duplicate check, then REST PATCH. Existing M-096 scoped UPDATE SQL proves one **name-only** case in Docker but does not yet safely implement the full student record.
- STATUS: direct REST PATCH without a new per-student staff/epoch/gate/audit boundary.

M-124 proved a restricted **CREATE** with `(category,code)` pre-insert locking, casefold unique constraint, staff + category grant, gate + actor audit. That implementation is **only in Docker fixtures** and not yet available in hosted Preview/staging/Production.

## M-125 implementation

- `server/api/_lib/staffStudentPreviewCutover.js` adds `staffStudentPreviewCutoverRequested` (nonempty mode enters guarded branch including typo) and `executePreviewStaffStudentMutation`. **Default OFF** when `JG_STAFF_STUDENT_CUTOVER` is unset/empty.
- Changes to `server/api/admin/students.js`, `server/api/admin/students/[id].js`, and `server/api/admin/students/[id]/status.js` branch **before** legacy shared admin auth **only if explicit mode/header is present**. Unset flag/header preserves old API behavior. Any invalid mode or requested operation with no safe backend denies, never falls back to direct REST.
- Strict Preview checks require `VERCEL_ENV=preview`, exact pinned isolated `SUPABASE_URL=https://jbalmcdlclnipljkurpe.supabase.co`, secret server key, `JG_STAFF_STUDENT_CUTOVER=preview`, `JG_STAFF_OIDC_MODE=preview`, matching verified HTTPS `JG_STAFF_STUDENT_ORIGIN` and `JG_STAFF_OIDC_APP_ORIGIN`, `JG_STAFF_STUDENT_CSRF_SECRET` (32+ bytes), real opaque `__Host-jg_staff_session` cookie, exact same-origin POST, derived `x-jg-staff-csrf`, strict normalized five-field student payload and an available non-degraded rate limiter.
- Only **POST /api/admin/students** can reach **one** `rpc/m125_student_create_with_row` with a server-generated `requestId`. No untrusted browser actorId, studentId, audit fields or caller-supplied session digest. No separate `students` GET/POST or caller-provided master snapshot. SQL owns staff category scope + lock.
- **GET student list, PATCH full student and PATCH status** are deliberately **503 not ready** under the explicit Preview student mode; no legacy authentication fallback. No student UI mode switch has been enabled. A complete Preview student management flow is **not ready yet**.
- The success response matches the existing student CREATE 201 shape: `{success:true,source:'supabase',student:{id,code,name,level,category,displayAll,isActive,createdAt,updatedAt},databaseDurationMs}`. Any mismatch from SQL fails closed and never exposes actorId/session/epoch/gate in the browser.
- `tests/fixtures/m125-staff-student-row-bridge.sql` adds a **Docker-only SECURITY INVOKER** wrapper around the restricted M-124 creator. It reads the created student row inside **the same PostgREST transaction**, rechecks source fields and returns the row. It does not widen service_role student INSERT/UPDATE/DELETE or expose private grants to anon.
- The wrapper is not deployed as a Supabase migration, so **do not set the Preview mode in hosted environments**. Its SQL is strictly a disposable test fixture.

## Verification tasks

`tests/m125-staff-student-preview.test.mjs` contains **8 offline tests** for configuration gating, valid cookie+CSRF, one RPC/DTO, hostile origin/body/cookie, deny unfinished verbs, DB/scope failures, forged SQL rows, live route wiring and 10+14 release gates.

`tests/m125-staff-student-preview-postgrest.test.mjs` contains **5 Docker HTTP tests** with real M-124/M-125 SQL and actual M-125 handler: source-backed CREATE/actor audit/gate; denied stale/unknown scope/duplicate; same code in a different category; bad browser requests and unimplemented methods; audit collision rollback and M-121/M-123 invariants.

`scripts/m077-local-postgrest-smoke.ps1` runs **M-125 after M-124 and before M-122's synthetic revocation**. No live migrations or school data. No new UI, default feature flags unchanged.

### Owner Windows verification

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD
node --test tests/m125-staff-student-preview.test.mjs
npm run qa:offline
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```

**Observed verification on `f5a771b1e34d49ac846a825fda6ca49bb040e879`:** dedicated M-125 offline **8/8**, full offline **207/207**, build **PASS** (Vite v5.4.21, 123 transformed modules), M-125 **5/5 Docker**, M-124 **6/6 Docker**, M-123 **5/5 Docker**, M-122 **5/5 Docker**, all earlier runner phases **PASS**, and Docker cleanup reported. Real HTTP proof included source-backed student CREATE, server-authenticated staff cookie/CSRF, atomic gate + actor audit, revoked/stale and missing-scope denial, duplicate and cross-category behaviors, GET/PATCH fail-closed, and audit-conflict rollback. The runner explicitly printed `Verified repository commit: f5a771b1e34d49ac846a825fda6ca49bb040e879`. The `rate_limit_degraded` warnings in earlier M-118 offline tests are intentional synthetic denial/fault-injection controls, **not test failures**.

**Next M-126 candidate:** complete the missing student UPDATE and STATUS operations as separately authorized, audit-atomic, gate-coordinated Docker-only proofs. In particular, UPDATE changing `(category, code)` must reserve the **new absent identity**, retain the old student's write gate, use DB-enforced uniqueness and consistently lock related report/epoch scope. Do not enable Preview or modify real school grants before this is proven and explicitly approved.

**Production tetap BLOCKED:** M-095 writer approvals **0/10** and M-090 archive release gates **0/14**. PR #3 remains Draft. The three live student endpoints still lack a formally approved live writer cutover; M-125 only supplies an opt-in guard and a test-only create proof. No alterations to parent PDF/Excel, counselor submitted semantics or official issuance.
