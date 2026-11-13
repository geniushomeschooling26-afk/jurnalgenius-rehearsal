# M-127 — Staff student UPDATE/STATUS Preview candidate (default-OFF)

> **Status: DOCKER-ONLY TECHNICAL PASS.** [Actions run #42622159299](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42622159299), exact tested commit `d5dcc4ae6d306802f40d4cb2179c8c4048f0c57a`: M-127 8/8 focused offline, full offline 219/219, Vite build PASS, M-127 4/4 disposable HTTP. **NOT hosted Preview/Production approval.** This document describes a new adapter to the M-126 **Docker-only** SQL fixture. It does **not** authorize installing SQL on hosted Supabase or setting any live environment flag.

## Verified runner evidence — 9 November 2026

The two GitHub Actions jobs **SUCCESS** on `d5dcc4ae6d306802f40d4cb2179c8c4048f0c57a`:

| Check | Result |
| --- | --- |
| `node --test tests/m127-staff-student-mutation.test.mjs` | **8/8 PASS** |
| `npm run qa:offline` | **219/219 PASS**, no fail or skip |
| `npm run build` | **PASS**, Vite v5.4.21, 123 modules |
| M-127 Docker/PostgREST real adapter | **4/4 PASS** |
| M-126 / M-109 Docker | **6/6 / 5/5 PASS** |
| M-125 / M-124 / M-123 / M-122 Docker | **5/5 / 6/6 / 5/5 / 5/5 PASS** |
| Earlier disposable phases / cleanup | PASS / cleanup reported |

An initial [failed Actions run #42622050088](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/42622050088) had a mistaken offline test assumption: `level=SMA` is allowed when `category=Independent`. The test input was corrected to a genuinely invalid level/category pair, **without weakening production validation**. M-127 Docker 4/4 already passed there; the fully successful second run above is the authoritative evidence.

The security boundary remains unchanged: M-126 SQL is not installed on school databases; M-127 is a separately default-OFF source-code candidate with no staff GET/gate-revision source or authorized hosted activation.

## Why M-127 is separate from M-125 and M-126

- M-125 provides a default-OFF Preview CREATE bridge; GET, UPDATE and STATUS fail closed under the existing `JG_STAFF_STUDENT_CUTOVER=preview` flag.
- M-126 established an isolated, restricted, atomic student UPDATE/STATUS SQL RPC, but it is not a hosted migration or a browser-accessible API.
- M-127 adds a separately opted-in PATCH handler candidate to the existing two student PATCH routes only. Its RPC is **absent in hosted Preview**, so enabling it there now would fail. The current student GET remains unimplemented for staff Preview and cannot supply a trusted gate revision for UI edits. No UI change was made.

## Flags and routing, all default OFF

- Existing `JG_STAFF_STUDENT_CUTOVER=preview` guard still required.
- Additional independent `JG_STAFF_STUDENT_MUTATION_MODE=preview` required for M-127 PATCH; unset/empty leaves the M-125 PATCH behavior **503 not ready**, not a legacy fallback.
- Any nonempty invalid M-127 value routes into the guarded candidate and returns **503**, never a legacy shared-password direct PATCH.
- `VERCEL_ENV=preview`, `JG_STAFF_OIDC_MODE=preview`, exact isolated `SUPABASE_URL=https://jbalmcdlclnipljkurpe.supabase.co`, secret server key, matching HTTPS origins and 32+ byte CSRF secret are required. This config check does **not** mean the Docker-only SQL is deployed.
- Only `PATCH /api/admin/students/:id` (update) and `PATCH /api/admin/students/:id/status` (status), with exactly one UUID route query `id`, pass the candidate. GET remains not ready. Without either cutover mode, legacy behavior is unchanged.

## Request and response contract

All operations require an opaque staff cookie, same-origin evidence, correctly derived CSRF token, strict JSON content type and size, and a non-degraded rate limiter. The browser provides no actorId, session digest, operation choice, audit request ID or SQL hold interval.

- UPDATE body **exactly** `{code,name,level,category,displayAll,expectedRevision}`; STATUS body **exactly** `{isActive,expectedRevision}`. All fields type-checked. CAS revision must be a nonnegative safe integer.
- The server generates a fresh `m127-<UUID>` audit request ID; derives session digest from the cookie and operation/ID from the route; calls **one** `rpc/m126_guarded_student_mutate` with other operation fields explicitly null.
- M-126 DB transaction owns staff role/session/grant locks, epoch lock, per-student CAS, identity advisory reservations, source mutation, actor audit and failure rollback.
- Positive result is accepted only if `actorId` and student UUID are well-formed, the action and student ID match, `gateRevision===expectedRevision+1`, and the canonical source-backed record exactly matches requested fields. Returns existing public `{success:true,source:'supabase',student,databaseDurationMs}` format, **no audit/session metadata**.
- Known conflict/scope/input errors are mapped to bounded HTTP codes; unexpected DB replies fail closed (503). Audit unique collision `23505` is mapped to 409 without leaking a database trace.

## Verification and required blockers

- Offline `tests/m127-staff-student-mutation.test.mjs`: 8 source/mock tests for mode, two operations, CAS, route/body/origin/CSRF/session/rate checks, known DB errors, forged DTO and gate state.
- Real HTTP `tests/m127-staff-student-mutation-postgrest.test.mjs`: 4 integration tests against disposable M-126 PostgREST after M-126 and **before M-122 revocations**. Source-backed updates, status, stale CAS and wrong scopes, duplicate destination, no archive changes.
- Runner: `scripts/m077-local-postgrest-smoke.ps1` installs SQL only from disposable fixtures inside an internal Docker network and cleans up containers/network.
- Required proof: focused offline, `npm run qa:offline`, `npm run build`, full disposable Docker sequence with M-109/M-126/M-125/M-124/M-123/M-122 regressions. **The required Docker-only proof has now passed on the exact tested commit above; this does not grant hosted rollout approval.**
- Formal M-095 writer release flags **0/10**, M-090 archive flags **0/14**, PR #3 Draft, Production BLOCKED. Real staff auth and permissions, hosted database isolation, missing GET/revision source, legacy writer cutover, browser E2E, staging rollout and explicit school approval remain separate prerequisites.
- Maintain the accepted parent PDF/XLSX design and counselor submitted-to-draft automatic inclusion. No new counselor verification step.

## Reproduction in an authorized disposable environment

```powershell
git rev-parse HEAD
node --test tests/m127-staff-student-mutation.test.mjs
npm run qa:offline
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\m077-local-postgrest-smoke.ps1
```
