# M-143E2 — Teacher Administration Operator Handoff (candidate only)

This document is a rehearsal operating procedure, NOT permission to enable hosted Preview or Production. Keep all release flags false and M095/M090 approvals 0/10 and 0/14 until explicit acceptance. Staff OIDC login is separately verified; the real browser test seeds only synthetic staff sessions via M138.

## Scope and prerequisites

- Operator is an individual active academic_admin with an explicit enabled teacher scope, an enabled teacher/subject scope, and a manage scope for the student. These scope records are operator-enrolled outside the UI; the UI cannot grant its own authority. Do not use the shared admin password.
- Independent database control m143_teacher_admin_private.control is default false. API requires exact JG_TEACHER_ADMIN_MODE=preview, JG_STAFF_DB_CONTRACT=clean-m143, JG_STAFF_OIDC_MODE=preview, VERCEL_ENV=preview, pinned project URL, HTTPS same origin and separate CSRF secret. UI requires VITE_JG_TEACHER_ADMIN_UI_MODE, VITE_JG_STAFF_STUDENT_UI_MODE and VITE_JG_STAFF_OIDC_UI_MODE all preview. These values describe candidate contracts, not activation instructions.
- Teacher credentials and assignments remain separate from counselor accounts; never reuse a shared credential or assume staff scope implies teacher admin scope.
- Confirm teacher identity using an institution-approved out-of-band process and authorized recipient before enrollment. Actual human identity verification and delivery are outside this software; the UI checkbox is an operator attestation, not independent proof.

## Provision or recover

1. Open /staff-preview/teachers from the individual staff shell. Load the permitted teacher list, select the intended person and read the current account revision.
2. For absent account (revision -1), provision a unique lowercase login. For existing account, select reset only after verifying the recipient and acknowledging that all active sessions will be revoked and the account disabled.
3. Server generates a 192-bit random password, sends only a salted scrypt hash to PostgreSQL, returns plaintext only on a strictly validated successful mutation. No password read endpoint, no automatic retry. Do not record password in logs, ticket, email thread, shared chat, screenshots, or browser storage. Do not request it in an audit trail. Browser response is no-store; operator is responsible for the chosen protected delivery channel.
4. Deliver the password through the approved confidential channel and verify recipient receipt. Close the one-time display. Leaving the page, hiding the tab or logout clears display. If it disappeared before handoff, reload the account and perform a new reset if necessary; the previous password cannot be retrieved.
5. Account is still disabled after provision/reset. Confirm the identity and delivery attestation, then explicitly enable at latest revision. Never activate if delivery is uncertain.
6. Teacher uses individual login; verify login succeeds with new credential. Old password and revoked sessions must not work. Do not ask teacher to send the password back to staff.
7. Set the exact student, subject and month assignment. Read revision then grant or revoke. No automatic continuation to next month. Revocation denies subsequent writes and detail that needs the removed scope; it does not delete historical journals or immutable archives.

## Uncertain results, conflict and incident handling

- 409 CAS/unique audit conflict or 503/network timeout: do not repeat automatically. Clear displayed secret and fetch the authoritative account and assignment state. If a credential was committed but not delivered, leave account disabled, verify target and use a fresh reset at current revision. If unexpected enabled status or suspicious changes, escalate to authorized operator and disable with current CAS.
- 401/403: clear UI and reauthenticate via individual OIDC, or request scope review; do not fall back to legacy routes.
- Logout clears view even if revocation cannot be confirmed. If uncertain, report to the authorized operator for verification; do not claim revocation succeeded.
- Operator audit is append-only: request ID, actor ID, teacher, exact assignment tuple when applicable, action, old/new revision and old/new enabled state. Never includes password/hash.
- For hosted acceptance, demonstrate the institution-approved identity/delivery procedure with synthetic accounts, confirm access review and credential incident playbook, verify all gates independently, and record signed approval separately. No real staff/student data or hosted credentials in CI.

## Verification

E2A exact 4613ac70adabd099caf64bc8446a2529a269ec2c: [CI #43246522042](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43246522042) all four SUCCESS. E2B exact 86e915f5ca80da7d922680b64ad35c68c0431baf: [CI #43246919882](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43246919882) real browser 2/2 PASS and both persisted observers PASS, prior 11 lock proofs PASS. E2C exact 6c253cc6c47f0622868e68040368331105389029: [CI #43247084368](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43247084368); 378/378 offline, Vite 133 modules; M-131 Chromium HTTPS (default-OFF + scoped Preview synthetic): success; M-143E2 Clean PostgreSQL/PostgREST + browser + concurrency + teacher admin: in_progress; M-077 Docker (M-130 + prior security regressions): in_progress; Offline QA + Build: success. Four additional admin-wrapper lock proofs require runtime evidence before final acceptance.

Remaining: hosted operator identity/delivery/recovery acceptance, full legacy read and Sheet sync closure, staging and production approvals. No release or deployment.

## M-143E2 FINAL PASS — actual browser and actual admin-wrapper concurrency

Exact candidate `6c253cc6c47f0622868e68040368331105389029` [Actions #43247084368](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43247084368): all four jobs SUCCESS; 378/378 offline, Vite 133 modules, six-pack fresh/upgrade/late rollback, real browser 2/2 PASS (D4A 8.6s, E2 5.3s), both persisted observers PASS, 11/11 D4B plus 4/4 E2 actual admin-wrapper blocking relationships PASS, independent student progress PASS, E1 lifecycle and all M077/Chromium regressions PASS. E2 races prove real teacher write vs scoped admin assignment revoke and password reset in both directions; 8 extra exact admin audit receipts, 2 actual journal audit receipts, unchanged gate/row on denied writer, all teacher sessions revoked. Operator handoff/recovery procedure: [candidate runbook](m143-teacher-administration-operator-handoff.md). Human identity verification and confidential delivery still require hosted operator acceptance; checkbox is attestation only. No live school database, credentials, releases or hosted flags changed. Next M-143E3 legacy raw read and Sheet sync inventory/closure, then staged approval. Writer 0/10, archive 0/14, productionReady/stagingReady/activateWriters/approvedHostedDeployment=false, PR #3 remains draft.
