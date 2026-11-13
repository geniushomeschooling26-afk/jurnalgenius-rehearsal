# M-126 — Student UPDATE/STATUS atomic writer (Docker-only)

## Verified GitHub Actions PASS — 9 November 2026

**M-126 Docker-only milestone PASS.** [Actions run #42619546714](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42619546714) completed **SUCCESS** on test commit `c61ab235e5ac934fe7211c3d1e1e18eaf84da31c` (branch `feat/counselor-report-foundation`). Linux GitHub-hosted synthetic Docker/PostgreSQL 16/PostgREST 12.2.8 runner, no live school Supabase connection.

- Focused M-109/M-126 offline source contracts PASS; `npm run qa:offline` **211/211 PASS**, 0 fail/skip; `npm run build` **PASS** (Vite 5.4.21, 123 modules).
- `./scripts/m077-local-postgrest-smoke.ps1` PASS: **M-109 5/5**, **M-126 6/6**, M-125 5/5, M-124 6/6, M-123 5/5 and M-122 5/5, earlier phases PASS and cleanup printed.
- M-109 observed the staff row lock while an in-flight writer held it; downgrade waited correctly; audit collision rollback and stale-session denial passed.
- M-126 audit-collision test reached the intended PostgreSQL SQLSTATE `23505`, then verified student source status and gate CAS revision rollback; its concurrent student UPDATE/STATUS checks passed.

**Release remains blocked.** Verified result is tied to tested commit and ephemeral environment only. M-095 0/10, M-090 0/14, PR #3 Draft, no Production/hosted migration/flag changes, and no real staff rollout. Active Preview GET/UPDATE/STATUS remain fail-closed. The earlier failures below are historical; they are not the current result.

## Historical failed retry status — 9 November 2026 (superseded by verified Actions PASS)

The owner's subsequent checkout `c0573aec20644ed0eafa587d8a9e33425adfed58` had **offline 209/211 (2 FAIL)** because the newly added M-126 source contract double-escaped regular expressions and looked for an obsolete `runtime NOT YET VERIFIED` phrase after this runbook was updated. The build still **PASS** (123 Vite modules). Disposable Docker phases through **M-108 PASS**; M-109 role-epoch HTTP tests **1/5 PASS** with `M109_STAFF_ROW_LOCK_NOT_OBSERVED`, then dependent restoration steps failed. **M-126 Docker was not reached on this attempt** (nor was M-122); cleanup was reported.

The branch now has **test-only fixes**: M-126 assertions match the actual `!before.is_active` and `23505` source text with correct regex escapes, and check durable Docker-only/fail-closed documentation rather than a temporary status sentence. M-109 lock observation uses an elapsed-time limit of 15 seconds instead of 65 HTTP polls; it **still fails** if lock is not observed, including if the writer finishes first. An offline M-109 contract guards the real-lock requirement. The severe slowdown visible in several Docker phases makes scheduling delay plausible, but **the exact M-109 cause is unconfirmed**. No SQL fixture, source writer, release gate or live school route was changed.

**Historical requirement, fulfilled on GitHub Actions test commit `c61ab235e5ac934fe7211c3d1e1e18eaf84da31c`.** The earlier 211/211 / Docker 5/6 result alone was insufficient; the later GitHub Actions Docker 6/6 now supports a technical PASS. Required: dedicated M-109+M-126 offline contracts, full offline **211/211 PASS**, build PASS, and Docker **M-109 5/5**, **M-126 6/6**, plus M-125/124/123/122 regression PASS and cleanup. If lock observation fails again, preserve elapsed/probe details instead of weakening or skipping the M-109 test.

**9 November 2026. M-126 local QA/build PASS; Docker 5/6 with one test-fixture failure; fix committed, Docker rerun REQUIRED before PASS.** The owner tested implementation commit `db3ade6d01e2714e014d6c1e05b21312d98266e1`: full offline **211/211 PASS**, 0 failed/skipped, Vite build **PASS (123 modules)**. Internal Docker phases through M-125 passed; M-126 had **5/6 PASS**, last audit-collision test failed because it passed the existing status unchanged and received the correctly rejected `{success:false,code:'NO_CHANGE'}` before reaching audit insertion. Fix commits `d17caa8638ede4cb8fe4cf8c25298b4077986dce` (toggle test input to `!before.is_active`) and `96a621387cd7d0c9afd2d64faa749d94302f4266` (offline regression guard). No production SQL or API was changed. Previous fully successful Docker baseline remains **M-125** implementation commit `f5a771b1e34d49ac846a825fda6ca49bb040e879`: Docker M-125 **5/5**, M-124 **6/6**, M-123/M-122 **5/5** each. Do not claim M-126 PASS until the owner reruns the fixed Docker test.

## Remaining P0 failure paths

Active `server/api/_lib/adminStudents.js` still sends independent REST PATCH for **full student UPDATE** and **student STATUS**. Earlier M-096 protected only a name-only UPDATE in synthetic Docker, not a full profile with code/category changes. Under opted-in M-125 staff Preview mode, GET/UPDATE/STATUS intentionally return 503; only CREATE has a restricted transactional bridge. M-095 `student_master` remains productionApproved=false.

## New isolated M-126 proof

`tests/fixtures/m126-student-update-status-transaction.sql` is **only a disposable Docker fixture** after M-125; it is NOT a `supabase/migrations` file or hosted Preview installation.

- Extends the **non-login, non-superuser, non-BYPASSRLS** M-124 private owner with narrowly scoped UPDATE columns on `students` and M-059 gate; existing `service_role` direct POST/PATCH/DELETE remains denied. No DELETE or archive INSERT privileges added.
- Strictly validates action, payload, student UUID, session digest, bounded request ID and CAS revision. `update` supplies canonical `code,name,level,category,displayAll`; `status` supplies **only** `isActive`. Null/other fields are rejected. No-op requests fail closed rather than forging audit.
- Locks revocable **staff session, staff role/auth epoch and exact existing-student manage scope**, then **master epoch FOR SHARE → student's M-059 gate FOR UPDATE → student source row FOR UPDATE**. Both current and destination category grants are locked inside the same transaction. A user's synthetic category grant is not a real school policy decision.
- `update` acquires transaction advisory locks on **old and new canonical (category,code) identity keys**, in a deterministic sorted order. A case-insensitive UNIQUE index installed by M-124 prevents non-cooperating inserts or duplicate destination. Status changes keep code/category unchanged.
- Enforces revision CAS, returns canonical **source-backed** student DTO with `gateRevision`, and atomically appends immutable `m126_student_mutation_audits` snapshots. An audit `request_id` conflict must roll back the student row AND gate revision. Owner cannot UPDATE/DELETE audit or INSERT official archives.
- Uses test-only students A and B, synthetic staff sessions/grants, and no Production school data. A synthetic admin scope is added to B **after all earlier negative controls** solely to verify unrelated per-student writes proceed while A's lock is held.

`tests/m126-student-update-status-postgrest.test.mjs`: **6 new internal Docker HTTP tests** — denies direct DML and anon; full UPDATE + actor audit; denies duplicate destination, wrong category/scope and malformed input; status CAS and no-op; concurrent UPDATE stale CAS with unrelated B proceeding; audit collision rollback and M-121/M-123/M-122 baseline. The runner executes M-126 **after M-125 and before M-122** synthetic revocation.

`tests/m126-student-update-status-contract.test.mjs`: **4 new offline tests** for active-route inventory, narrow owner/RLS/CAS/identity lock invariants, runner isolation and unchanged 10 writer + 14 archive release gates. No active student route or front-end design changed in M-126.

## Optional local Windows reproduction (GitHub Actions PASS already verified)

```powershell
cd C:\Users\FLYONZ\Documents\GitHub\jurnalgenius
git pull --ff-only
git rev-parse HEAD
node --test tests/m126-student-update-status-contract.test.mjs
npm run qa:offline
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```

**Observed on pre-fix commit `db3ade6d01e2714e014d6c1e05b21312d98266e1`:** full offline **211/211 PASS**, Vite build **PASS (123 modules)**, Docker M-126 **5/6** (failure in sixth test only); Docker M-125 **5/5**, M-124 **6/6**, M-123 **5/5**, all preceding phases PASS. **M-122 Docker phase did not run** because runner stopped at M-126; cleanup was reported. The failed assertion got HTTP 200 `{code:'NO_CHANGE',success:false}` instead of a PostgreSQL duplicate-audit error (SQLSTATE `23505`); the test had mistakenly passed `before.is_active` for a status mutation. The new case passes `!before.is_active`, forcing audit INSERT and its intended unique conflict; subsequent code asserts the source row and gate remain unchanged. The additional offline contract prevents that regression. **Historical target after fix (subsequently observed on GitHub Actions):** full offline **211/211**, build PASS, M-126 Docker **6/6**, M-125 Docker **5/5**, M-124 **6/6**, M-123 and M-122 **5/5** each, all prior phases PASS and cleanup. If the corrected test reveals a true rollback defect, fix it in the disposable fixture only and rerun; do not promote M-126 or change hosted databases.

**Production tetap BLOCKED.** All M-095 writer gates **0/10** and M-090 archive release gates **0/14** are not approved; PR #3 stays Draft. This is a Docker-only UPDATE/STATUS proof, not a working Preview UI flow. M-125 GET/UPDATE/STATUS remain fail-closed; no school database change, no feature switch activation, no PDF/XLSX redesign, and counselor submitted is automatically included in the parent draft without a new approval step.
