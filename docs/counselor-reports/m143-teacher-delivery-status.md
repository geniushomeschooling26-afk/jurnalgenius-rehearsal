# M-143E3C2 — Teacher journal delivery status candidate

Scope: disposable SQL, existing clean Preview teacher transport and UI. No hosted changes. Status is metadata only, same ownership scope as teacher history; unlike detail, it does not read student assignments or student notes. Teacher session digest is server-derived, live teacher epoch and session expiry checked under same session/master shared-lock order; update privileges on session/epoch are lock-only with RLS WITH CHECK false. One source/outbox snapshot; no claim, retry, source mutation or receiver call.

RPC `m143_teacher_delivery_status(p_digest,p_journal)` returns null for denied/missing journal, otherwise exactly success, journalId, sourceRevision, latestAcknowledgedRevision (nullable), state. State missing, pending, retry, leased, lease_expired or acknowledged. Older ACK never marks current revision acknowledged. ACK is DB worker receipt, not direct verification of Google Sheets. Historical journals without current job are missing, not synced. Caller cannot provide teacher ID. Browser roles cannot invoke RPC directly.

Existing POST /api/teacher/journal action deliveryStatus uses same preview configuration, origin, CSRF, cookie, strict rate limiter, strict response validation and no-store. UI explicit per-history-row check, clears previous snapshot on reload/month/save/logout; labels snapshot and warns if source revision differs from loaded history. No polling or auto-retry. Previous M143D4 actual browser extended to check revisions 0/1; actual PostgREST teacher test validates create/replace/logout and browser denial; rolled-back runtime covers old ACK, all six states, wrong teacher and expired/revoked sessions; catalog checks privilege boundaries. No real Sheets call. Candidate CI pending.

Prior E3C1 database-only FINAL PASS: Actions #43353192934 exact 7ac41c8, 395/395 offline, 4/4 jobs, ten packs, both health catalog checks and runtime/PostgREST PASS. E3C3/E3C4 remain; operator facade, scheduler and real Sheets, retention and approvals remain blocked. No school DB, GAS, Sheet or deployment.


## M-143E3C2 initial failure and corrected verification candidate

[Actions #43359824127](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43359824127), exact `a48048f5883618c0701d158f80236b81af1a3450`: 3/4 jobs SUCCESS, full offline 398/398, Vite 133 modules, synthetic Chromium and M077 PASS. Clean rehearsal installed pack 011 and prior catalogs including E3C1 passed; E3C2 catalog default-denial invocation failed with PostgreSQL `cannot execute SELECT FOR SHARE in a read-only transaction`. This is a test transaction incompatibility, not a syntax or authorization failure. Corrected catalog preserves read-only ACL/owner checks and moves the same denied-session assertion into an independent read-write transaction, SET LOCAL ROLE service_role, always rolled back. Added offline regression enforcing the separation. Pack 011, source/epoch/session locks, RLS and API/UI unchanged. Actual clean runtime/browser/concurrency for E3C2 not reached in failed run; corrected verification pending. M144/M145 remain blocked; no hosted changes or release approval.


## M-143 CI trigger repair — corrected E3C2 candidate still pending

Commit `da2e7d8ced3a8cddc63001980925008e426e9ec9` is branch HEAD but no workflow run exists for that SHA: the disposable workflow push filter stopped at tests/m143o-* and tests/m143-* does not match m143p-/m143q- files. Replaced enumerated M143 test paths with quoted tests/m143* (root-level files only), retaining exact candidate branch, existing paths, workflow_dispatch, contents:read and all jobs. Added offline regression for filter coverage. This is a CI trigger correction, not a database change. The E3C2 read-only/catalog fix is unchanged; candidate runtime still pending. No hosted deployment or approvals.


## M-143E3C2 FINAL PASS — Journal Delivery Status

Exact `888c10491c79f1347ef7214285ccdf9ae013624a` [Actions #43362975295](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43362975295): 4/4 jobs SUCCESS, offline 400/400, Vite 133 modules, eleven packs fresh/populated/late rollback, E3C2 catalog twice and service-role denial, all six runtime states, stale ACK, cross-teacher and revoked/expired denial, actual PostgREST teacher action and real browser 2/2, existing security/concurrency regressions PASS. Prior catalog read-only mismatch corrected without removing locks; CI path filter corrected. No hosted or real Sheets acceptance; release flags remain false.
