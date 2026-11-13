# M-143E3C4A — Residual privilege inventory candidate

Baseline: E3C3 FINAL PASS on 1b060b9, Actions 43363525487, 404/404 offline, 4/4 jobs. This is an audit gate, not activation or full operational closure. Eleven SQL packs unchanged.

## Effective privileges

Catalog `tests/m143s-residual-privilege-catalog.sql` checks 17 restricted owner roles (no login/superuser/bypass RLS/inherit/create role/create database, no membership from browser/service roles); 14 private schemas (no browser usage or browser/service create); all ordinary private tables and 19 named public protected tables plus seven explicit audit exceptions. No effective browser/service raw DML, including column-level grants, DELETE/TRUNCATE/TRIGGER; RLS required. No browser SELECT; service SELECT only on seven named audit exceptions. 12 exact M143 public signatures and 23 private functions with exact owner, definer/invoker and service execute, fixed search_path, browser execute denied, overloads fail. Older milestone catalogs still apply; not a claim about every baseline public function, extension, storage or hosted role.

## Remaining raw audit reads

- public.m140_counselor_write_audits
- public.m142_counselor_admin_audits
- public.m107_master_write_audits
- public.m124_student_create_audits
- public.m126_student_mutation_audits
- public.m101_academic_write_audits
- public.m104_journal_write_audits

Existing service_role SELECT only; no write, no browser read. These are residual exceptions, not a release waiver. Before staging approval decide whether to revoke, replace with scoped operator audit read, or document reviewed operational need and controls. No audit payload is exported or queried by this catalog; no new grant in candidate pack.

## Proof

Fresh, populated and post-runtime inventory. Disposable fresh DB negative probes: column SELECT on journals and an extra service-only public m143_teacher_read() overload. Each requires its exact error marker; both reverted; failure aborts isolated runner. Offline checks inventory coverage and runner wiring. No hosted env or school data. CI pending.

## Open operational gates

E3C4B operator auth/health facade; E3C4C bounded worker scheduling/recovery and lease budget; E3C4D final inventory, runbook, residual audit decision and staging handoff. Bulk/monthly export and legacy HTML parity remain excluded; real Sheets, retention, credentials/role enrollment, M095/M090 approvals and hosted tests remain blocked. All four release flags false, PR #3 draft.


## M-143E3C4A FINAL PASS

Exact `9e9b46413ec0f10c8ad220fac7712df9006efb12` [Actions #43364124167](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43364124167): 4/4 SUCCESS, offline 407/407, Vite 133 modules, fresh/populated/post-runtime residual catalogs, exact negative column grant and overload probes, browser 2/2 and concurrency PASS. Seven existing audit SELECT exceptions remain open review items; no hosted approval.


## M-143E3C4D candidate — final disposable operational closure

Pack 013 revokes exactly seven historic raw audit SELECT grants from public/anon/authenticated/service_role; restricted append owners and audit rows unchanged. Effective catalog now requires zero raw SELECT exceptions across reviewed tables; fresh negative probe restores unauthorized audit SELECT, requires exact error, revokes and reruns catalog. Actual PostgREST raw-table denial expanded to all seven audits; earlier append/transaction runtime and full regressions remain mandatory. Machine-readable handoff enumerates separate hosted gates, no approval implied; no auto retention/purge/slot reuse, no backfill or automatic reconciliation writes. Read-only reconciliation procedure compares source revision, immutable job/reservation, exact receipt and actual slot; synthetic recovery already verified, real Sheets acceptance pending. Candidate runbook records stop/recovery, monitoring and capacity rules. 13 packs, flags false, M095 0/10, M090 0/14, PR #3 draft. CI pending; M144/M145 BLOCKED pending explicit authorization and hosted evidence. Full clean production functionality, bulk/HTML parity, historical backfill, master reprojection, retention/rotation, real Google credentials/worker/scheduler heartbeat and hosted roles not claimed.
