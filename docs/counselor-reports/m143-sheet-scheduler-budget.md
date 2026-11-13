# M-143E3C4C — Bounded scheduler candidate


## M-143E3C4B FINAL PASS

Exact `03fa34b5e688e5f65201c3d623c210bda1bce07a` [Actions #43366585416](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43366585416): all 4 jobs SUCCESS, 412/412 offline, Vite 133 modules, 12 packs fresh/populated/late rollback, operator catalog twice, explicit grant/role/revocation/expiry/epoch runtime, actual PostgREST authorized/denied, browser 2/2, residual inventory and prior security/concurrency PASS. Corrected fixture only. No hosted enrollment, UI, approval or activation.


## M-143E3C4C candidate — bounded scheduler tick and recovery

Default-OFF isolated-candidate scheduler, one job per externally invoked tick, local overlap guard, DB SKIP LOCKED/lease/immutable slot fence across processes. 50s total monotonic budget, claim/reserve/finish 5s each, delivery 30s, 5s margin, DB lease capped at 60s and actual returned expiry. No reserve or delivery without sufficient remaining budget; fail/ack only if finish fits; unknown outcome waits for database recovery; no immediate retries. AbortSignal passed to trusted RPC and Sheets token/fetch chain, per Google request 8s and token signal 2s, overall delivery bound. Cancellation cannot prove remote write stopped; immutable slots and readback remain required. Existing actual PostgREST persistent receiver lost-response/restart/stale revision test uses budgeted worker. Scheduler tick returns only state/code. No hosted cron, secrets, external job trigger, production activation or real Google acceptance; deployment scheduling and retention still require M144. Twelve SQL packs unchanged; seven audit exceptions and other E3C4D decisions remain. CI pending.

## Operator runbook

Invoke one tick on an isolated candidate runner, never use legacy GAS or retry cron. No automatic timer or hosted route is installed. Stop on disabled, denied, destination_blocked or inconsistent health; investigate configuration. Idle/busy: no action. Retry waits for persisted next_attempt_at; unknown claim/reserve/finish waits for lease expiry and next authorized claim. Expired lease recovery uses the same immutable job and reserved slot; a readback matching the exact payload can ACK without another write. Superseded job is never ACKed as current. A lost remote response may have committed; cancellation is not rollback. Do not reset allocator or reuse slots. Real scheduler trigger, bounded host runtime, credential provisioning, Google acceptance, retention, alerting and owner review remain gated. Status snapshot is not a scheduler heartbeat.


## E3C4C initial verification and assertion correction

[Actions #43367188841](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43367188841), exact `158b520e00a3e0552bcb66bda0def3c206d5ed0e`: 3/4 jobs SUCCESS; offline 416/417 due solely to deep-equality assertion expecting {state:'retry'} from internal runBudgetedSheetDeliveryOnce, which correctly returns state plus jobId/journalId/revision on persisted retry. Clean rehearsal, 12 packs, actual browser 2/2, budgeted PostgREST persistent receiver lost-response/restart recovery, prior concurrency and residual/operator checks passed. Corrected test requires full exact internal retry DTO, preserves no-send and exact claim/reserve/fail assertions, strengthens short-lease/wall-clock rollback and lost-response assertions. Added separate scheduler factory test proving persisted retry response strips internal job identifiers (not just idle); target 418/418. No worker code, budget, transport, SQL or ACL change. E3C4C corrected CI pending; E3C4D/M144/M145 remain gated, flags false.


## M-143E3C4C FINAL PASS

Exact `2ed2f45a6e9ec274edb457551e5946957d4a0e0f` [Actions #43372329174](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43372329174): 4/4 SUCCESS, 418/418 offline, Vite 133 modules, all six budget/clock/unknown/overlap/cancellation/status tests, twelve packs fresh/populated/late rollback, actual budgeted PostgREST persistent file receiver recovery, real browser 2/2, operator authorization and residual catalogs PASS. Prior assertion corrected without worker change. No hosted scheduler, credentials, live Google or release approval.
