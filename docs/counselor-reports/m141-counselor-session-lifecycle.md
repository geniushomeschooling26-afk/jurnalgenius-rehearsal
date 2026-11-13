# M-141 — Counselor individual session lifecycle and scoped UI

2026-11-12 (Asia/Jakarta). Candidate implementation; hosted staging and Production remain BLOCKED.

## Behavior

Independent counselor username/password accounts live in a private RLS schema. Password verification uses bounded asynchronous scrypt; no shared counselor password, academic_admin role, browser teacher ID, or legacy HMAC cookie is accepted. Only opaque random session cookies reach the browser; the database stores purpose-separated SHA-256 digests and teacher epochs with a four-hour expiry. Login rechecks the credential hash under lock before issuing a session. Account update/delete atomically revokes existing sessions; teacher status/code changes invalidate epochs. No hosted accounts or credentials were provisioned.

New default-OFF endpoints: POST `/api/counselor/login`, GET `/api/counselor/bootstrap`, POST `/api/counselor/scoped-read`, POST `/api/counselor/logout`. Exact paths, pinned Preview config, same-origin Fetch Metadata, CSRF for data/logout and strict rate-limit decisions deny by default. Bootstrap returns only CSRF after source-backed session validation. Logout clears the cookie but reports 503 if durable revocation fails; it never claims success on a database failure.

Scoped reads take an exact month, optional student UUID and optional UUID cursor. They lock the session, capture at most 50 locked grants in stable order, then master epoch/student gate/teacher/student; reports are returned only for the session's teacher. Bootstrap has no student grant requirement and confers no student access. A new grant appearing between SQL statements cannot enter the captured list. Report DTOs preserve version CAS, and browser requests never choose the counselor identity.

Standalone `/counselor-preview/reports` is enabled only by build-time `VITE_JG_COUNSELOR_UI_MODE=preview`. Login, monthly scoped student navigation, draft save/edit, submit and logout call the actual lifecycle/M-140 interfaces. CSRF is refreshed before each operation. A failed mutation requires explicit reload; it is never automatically retried. Submitted/verified history is read-only and submitted content enters parent draft automatically. No browser local/session storage is used. The existing home menu has not been activated for this staged UI.

Legacy session, student list and report list routes return 410. This is intentionally incompatible with the old counselor UI; the candidate is NOT deployable to a school. M-140 write endpoints and parent PDF/XLSX design are unchanged.

## Verification and limits

- Focused offline M-141 7/7 and full offline 332/332 PASS on the exact CI-tested baseline below.
- Vite build PASS, 126 modules on the same baseline.
- New actual PostgreSQL/PostgREST tests: 4 cases, wired after M-140 in the disposable M-077 runner; PASS on the exact baseline below.
- New Chromium tests: default-OFF + mobile login-to-logout flow against real handlers with a synthetic in-memory RPC simulator; PASS on the exact baseline below. This is not database or school acceptance.
- SQL lives only in `tests/fixtures`. The separate test controls contain synthetic credentials and revocation/lock probes and MUST NEVER be deployed.
- No Docker/psql installed in this workspace; database execution uses the existing GitHub Actions disposable runner.

Remaining: real school account provisioning/reset/recovery and identity verification policy; operational session cleanup; hosted proxy/rate-limit validation; clean migration/rollback rehearsal; real browser plus PostgreSQL composed hosted acceptance. Password enrollment is an operator-controlled candidate, not an approved school authentication rollout or external IdP integration.

M-095 writer approvals 0/10; M-090 archive approvals 0/14; PR #3 OPEN/DRAFT; productionReady=false; activateWriters=false. No school Supabase changes, hosted flags, deployment, merge or report publication.

## Verified baseline and UI follow-up

[Actions #43197897977](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43197897977), exact SHA `f477963eb2e93a2d876c8645898522b32613813f`: all three jobs SUCCESS; M-141 focused 7/7, offline 332/332, build 126 modules, actual disposable M-141 PostgREST 4/4, Chromium 11/11 total (2 M-141 + 9 prior), disposable cleanup reported. No hosted acceptance.

Follow-up UI correction `e04f6dd` keeps the scoped list version/status aligned after successful save/submit/detail reload and disables stale list reselection after uncertain mutation; an explicit reload is required. Browser regression `a476f7e` verifies reselecting a saved draft and submitted read-only report. Workflow trigger correction `24c3d2f70a31a3f04752f9e22eaf96d5cfc9a56a` covers M-141 UI/test/config changes. [Fresh Actions #43211680707](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43211680707) completed all three jobs SUCCESS on that exact source SHA. M-141 final technical PASS; hosted acceptance remains blocked. No SQL, writer or archive release gate, hosted flag or report layout change.
