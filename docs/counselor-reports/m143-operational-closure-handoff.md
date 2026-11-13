# M-143E3C4D — Operational closure and M-144 handoff (candidate only)

Baseline: E3C4C FINAL PASS 2ed2f45a6e9ec274edb457551e5946957d4a0e0f, [Actions #43372329174](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43372329174), 418/418 offline, 4/4 jobs. Candidate pack 013 closes seven raw audit SELECT exceptions; previous append owners and transaction audit remain. No new role, function, writer, production migration or data rewrite. Exact final inventory: 18 restricted owners, 15 private schemas, 13 public M143 RPC signatures, 24 private M143 functions, zero raw SELECT exceptions for covered tables. Older milestone catalogs still apply. This is NOT exhaustive hosted platform/extension/storage/default privilege acceptance.

## Audit access decision

- public.m140_counselor_write_audits
- public.m142_counselor_admin_audits
- public.m107_master_write_audits
- public.m124_student_create_audits
- public.m126_student_mutation_audits
- public.m101_academic_write_audits
- public.m104_journal_write_audits

Retire existing raw service_role SELECT in candidate only. Do not regrant for convenience. Trusted privileged DB observer in disposable tests may inspect counts and atomic audit rows. School operational audit access requires separately reviewed scoped, minimized read contract or approved restricted DB administration process; no browser audit export or public endpoint is added. Existing historical audit rows unchanged. Real school dependencies and external tools must be reviewed during M144 before cutover.

## Retention and capacity freeze

PostgreSQL is authoritative; Sheets is a sensitive derived ledger. 500 revision slots, not 500 journals. 134 rows x 12 columns per slot; never reuse, compact, sort, change binding, or delete slots. Outbox stores raw student projection; no automatic deletion, no payload trimming, no rotation, no historical backfill. No indefinite retention approval is implied. Owner/privacy reviewer must set purpose, duration, access, disposal/backup lifecycle and approved rotation/reconciliation design before actual school projection. Capacity full: stop new Sheet delivery, retain source records, do not reset counter. Plan capacity review before activation and on each operational review. Do not export raw payload to logs/tickets. Sandbox only synthetic data.

## Read-only reconciliation procedure (operator, isolated candidate)

1. Disable delivery/scheduler admission using approved operator controls; wait for in-flight tick to finish or expire. Observe aggregate health. Never rely on process cancellation to prove remote write rolled back.
2. From a consistent privileged database observation, record current journal revision, corresponding immutable outbox job/digest/state and slot reservation. No student payload in evidence. Missing current job is an incident/backfill decision, not permission to manufacture a job.
3. Read exact reserved grid range from pinned binding; validate typed full-slot readback using decodeSheetSlot and compare exact job, journal, revision and digest. A valid old slot is not proof of current source delivery. Reject conflicting, partial or duplicate revisions; preserve evidence without copying PII.
4. Compare current source vs delivered revision. Blank reserved slot on pending/retry/expired lease: allow only normal authorized claim/retry after fixing cause. Identical readback: normal current lease can ACK via existing worker. ACKed but blank/mismatched, orphan reservation, future job, drift or inconsistent allocation: stop, investigate, no automatic overwrite/requeue or reset. Superseded jobs never ACK as current.
5. Re-enable only after authorized incident owner confirms scope, integrity, capacity, current worker credentials and corrected configuration; run bounded synthetic/approved probe and check aggregate. No manual mutation of audit/outbox/receipt.

This is a procedure, not an implemented full ledger scanner, bulk backfill or production reconciler. Actual PostgREST + persistent file model recovery passed E3C4C. Real external Sheets proof remains M144.

## Operational response

- Disabled/denied: no automated enable; review authorized grant, worker expiry, and control state.
- Busy/idle: no immediate retry; external scheduling policy still pending.
- Retry: respect persisted backoff. Claim/reserve/finish unknown or budget deferred: wait for lease expiry and normal claim. No duplicate send or manual ACK.
- Inconsistent, unconfigured or capacity_full: stop scheduler; escalate to operator; inspect read-only metadata.
- Degraded/backlog: compare current revision counts, retry and expired leases; use aggregate, not raw logs. Active workers means valid enrollment, not live heartbeat.
- Recovery: preserve source/history, deny first, use reviewed forward repair; no legacy writer fallback. Backup/restore rehearsal with actual target and explicit approval mandatory before cutover.

## M-144 / M-145 handoff

Machine-readable `db/rehearsal/m143/operational-handoff.json` has 15 unresolved hosted gates; every evidence field null and every readiness flag false. It is a check list, not approval. M095 0/10 and M090 0/14 are not advanced by disposable tests. Required order: authorize isolated hosted staging, confirm target ACL/default privileges and backup/restore, run 13-pack migration on approved data, enroll real authorized users, prove live P0 endpoint authorization and legacy cutover, isolated real Sheets synthetic acceptance, hosted scheduler and privacy policy/rotation, review remaining feature parity and go/no-go. Do not apply to school production; do not merge PR #3 or change flags until approvals and evidence. Existing preview-only environment guards remain; no production route activation. Final operational closure candidate pending CI.



## M-143E3C4D FINAL PASS — disposable candidate closure

Exact `2b0f39dee6a8dbcdc6888b2077161fafcdae10bf` [Actions #43372921124](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43372921124): 4/4 SUCCESS, offline 421/421, Vite 133 modules, all 13 packs fresh/populated/late rollback, historical preservation, prior restricted-role/runtime/browser 2/2/concurrency and worker recovery. Fresh negative audit drift exact marker PASS, final residual catalog 18 roles/15 schemas/13 public RPCs/24 private functions, all seven raw audit reads closed, actual PostgREST denial and existing append/transaction audit evidence PASS. No hosted DB or Google API proof. M143 disposable scope FINAL PASS only; M144/M145 blocked; all release flags false; M095 0/10, M090 0/14, PR #3 draft.
