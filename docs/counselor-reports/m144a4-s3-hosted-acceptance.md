# M-144A4-S3 — Final evidence and hosted acceptance

S2 FINAL PASS, rehearsal only. S3 source-only; hosted BLOCKED. Tested SHA f47ec589dcbd85106fc1ee706098890271e1cc00, tree c9394da3010a8acd72daceeccef06f92052b673c; 4 workflows, 9 jobs; S1 29/29, S2 focused 85/85, offline 439/439, SDK 9/9. Exact run/job IDs, markers, image locks and protected objects: [evidence](../../tests/fixtures/m144a4-s3-final-evidence.json). No hosted evidence inferred.

## Exact proposed configuration (not applied)

[Machine plan](../../tests/fixtures/m144a4-s3-hosted-acceptance.json). Staging jbalmcdlclnipljkurpe, excluded production qsrkbfxhlhmwsekwcxkx. Exact public client, code flow, none token auth, openid, PKCE S256, state/nonce, RS256 and reviewed public JWKS. Exact redirect https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app/api/admin/staff-oidc/callback; consent /oauth/consent; login /auth/staff-login; landing /staff-preview/session. Restricted synthetic signup, dynamic registration off.

- `VERCEL_ENV=preview`
- `SUPABASE_URL=https://jbalmcdlclnipljkurpe.supabase.co`
- `JG_STAFF_OIDC_MODE=preview`
- `JG_STAFF_OIDC_REPEAT_CONSENT_MODE=preview`
- `JG_STAFF_OIDC_APP_ORIGIN=https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app`
- `JG_STAFF_OIDC_ISSUER=https://jbalmcdlclnipljkurpe.supabase.co/auth/v1`
- `JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT=https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/authorize`
- `JG_STAFF_OIDC_TOKEN_ENDPOINT=https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/token`
- `JG_STAFF_OIDC_AUTH_ONLY_MODE=preview`
- `VITE_JG_ACADEMIC_AUTH_UI_MODE=preview`
- `VITE_JG_STAFF_OIDC_UI_MODE=preview`
- `VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE=preview`
- `VITE_JG_ACADEMIC_AUTH_PROVIDER=https://jbalmcdlclnipljkurpe.supabase.co`
- `VITE_JG_ACADEMIC_AUTH_APP_ORIGIN=https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app`
- `VITE_JG_ACADEMIC_AUTH_ONLY_MODE=preview`

VERCEL_ENV platform-managed. VITE public bindings must also be available to server runtime; same registered client ID both sides, staging publishable key browser only, server staging secret and CSRF secret >=32 chars, reviewed public RS256 JWKS pin. Record presence/scope only, no secret values. All 21 conflict flags in machine plan unset, including VITE_JG_STAFF_STUDENT_UI_MODE. Additional holds for counselor session and sheet modes. These holds are not an exhaustive inventory of legacy writer capabilities; verify actual ingress, all non-admin routes, Data API and independent writer gates. Auth-only admin guard is not a global data-plane firewall.

## Hosted gates: 0/13

1. **renewed_metadata_only_authorization** — metadata; owner/security reviewer/operator. Evidence: Fresh signed read-only scope, exact project and window. Stop: Expired or missing approval.
2. **target_project_identity_and_isolation** — metadata; staging operator. Evidence: Project/org, synthetic-only attestation, no replica or external production coupling. Stop: Wrong ref, real data or coupling.
3. **exact_preview_origin_and_deployment_isolation** — metadata; deployment reviewer. Evidence: Exact Preview project/branch/origin, protected ingress, old deployment inventory. Stop: Unverified alias or accessible old deployment.
4. **hosted_oauth_registration_and_settings** — metadata; auth reviewer. Evidence: Public client, exact callback, consent path, restricted signup, dynamic registration off. Stop: Wildcard, confidential client or open signup.
5. **discovery_rs256_jwks_and_rotation** — metadata; auth reviewer. Evidence: Exact discovery, RS256 public kid/fingerprint, key rotation/cache review. Stop: Foreign issuer, wrong algorithm or private key exposure.
6. **frontend_server_config_alignment** — metadata; deployment reviewer. Evidence: Exact env alignment, server runtime VITE public bindings, secret scope/presence only. Stop: Mismatched config or writer flag.
7. **synthetic_admin_provisioning_and_directory_mapping** — provisioning; identity operator. Evidence: Approved synthetic admin, immutable issuer/subject mapped to active academic_admin. Stop: Real user or email/claim-based authorization.
8. **baseline_and_candidate_db_readiness** — database; database operator/reviewer. Evidence: 14 baseline/13 pack mapping, separately approved M138 installation, backup/recovery. Stop: Missing RPC or unreviewed DDL.
9. **api_role_acl_rls_and_exposure** — database; database security reviewer. Evidence: Exposed schemas, effective ACL/RLS/default grants; no browser direct DML/private exposure. Stop: Unexpected grants/exposure.
10. **auth_only_landing_and_writer_isolation** — auth; auth operator/reviewer. Evidence: Actual landing, all writer holds, admin/student denial, zero academic writes. Stop: Data access or writer enabled.
11. **hosted_real_login_repeat_and_negative_acceptance** — auth; auth operator/reviewer. Evidence: First/repeat/logout, actual M138 issuance/revoke, negative tests. Stop: Unexpected session, replay or failed revoke.
12. **teacher_counselor_staging_regression** — auth; teacher/counselor reviewer. Evidence: Existing no-email independent credentials and scoped sessions; separately isolated phase if flags conflict. Stop: Credential change, scope leak or writer requirement.
13. **rollback_recovery_and_operator_review** — recovery; owner/security/recovery reviewer. Evidence: Deny-first rollback, scoped revoke/expiry and isolation verification, signed review. Stop: Residual access or unconfirmed revoke.

Gates 1–6 require renewed explicit metadata-only authorization; no login, settings change, DDL or deployment. Prior window expired. Gates 7–9 require separate provisioning/database authorization; 10–12 separate isolated auth window after DB acceptance. Gate 13 recovery review. Teacher/counselor tests needing conflicting flags must be separately approved and isolated without enabling writers; no claim of simultaneous support. No gate auto-promotes from rehearsal.

## Negative acceptance

- default_off: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- foreign_issuer: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- cross_project_provider: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_authorization_endpoint: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_token_endpoint: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_origin: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- callback_substitution: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- client_id_mismatch: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wildcard_redirect: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- invalid_expired_state: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_pkce: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_nonce: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_audience: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_rs256_signature_or_kid: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- algorithm_downgrade: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- foreign_authorization_id: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- missing_binding_ticket: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- explicit_denial: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- unknown_inactive_auditor_staff: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- session_replay: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- wrong_logout_csrf: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- legacy_proof_mismatch: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- student_admin_data_denial: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- writer_flag_conflict: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- hosted_fixture_bypass: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.
- revocation_false_unavailable: reject/fail closed; no unauthorized session or data writes; record only redacted status, SHA and reviewer.

Synthetic only. Negative provider cases needing alternate settings require separate approval; use disposable fixtures rather than changing hosted signing keys or probing another provider. No hosted execution authorized.

## Deny-first rollback and revocation (procedure, not authorization)

1. Isolate Preview ingress and old deployments; stop new start/callback requests while retaining server auth-only admin deny and independent writer holds. Never simply unset auth-only (legacy admin routes return). Maintain isolation throughout recovery.
2. In separately approved isolated recovery access, use existing same-origin logout-bootstrap then POST logout with mode headers and purpose-separated CSRF. Require M138 revoke true and resolve null. Cookie removal alone is not proof. Normal logout needs OIDC preview and aligned configuration; if already disabled, do not reopen public ingress. Use separately approved isolated recovery or reviewed scoped operator-side M138 revoke procedure. No bulk revocation endpoint, blanket SQL deletion, M047 regrant or production fallback.
3. False/unavailable revoke: keep isolated, escalate, no success claim. Verify scoped revoke or expiry under isolation; expiry is not explicit revoke. Session TTL 3600s; attempt/consent 300s. Provider grants/refresh sessions separate; separately authorize synthetic provider cleanup, never unrelated users.
4. Disable OIDC and browser auth flags, retain server auth-only deny even with inconsistent config. Verify callback/replay/stale cookie and admin/data access denial, no new sessions or source writes. Restore only independently reviewed safe previous Preview configuration after explicit approval; do not automatically restore legacy access.
5. Record redacted timestamps, counts, public key fingerprints, run IDs, expected/actual status, operator and reviewer. Stop for production binding, real data/identity, unexpected session, writer/data access, secret exposure, unconfirmed revoke or expired approval.

## Closure boundaries

S3 CI checks Git objects, historical auditors at their exact SHAs, evidence and plan pins, and mandatory blocked exit 2. R1 additionally permits exactly one historical workflow routing change: the S2 workflow explicitly checks out the immutable tested SHA and triggers only on its own workflow file or manual dispatch. Its run is historical evidence, not a test of current S3. S3 verifies the original S2 workflow blob at the tested SHA and separately pins the reviewed historical workflow replacement. All other S2 tracked files remain unchanged. It does not rerun actual browser/database suites or query GitHub historical logs; those were checked before commit. Git pins detect drift, not external signed attestation. All hosted flags false, 0/13 auth gates, prior 0/15 hosted gates, writer 0/10 and archive 0/14. No hosted action or deployment. Next: separate renewed metadata-only authorization.

## S3-R1 CI routing closure

Initial source-only S3 run 43554155539 job 132323088995 passed all 27 contracts, historical S1 29/29, S2 controlled delta and mandatory hosted HOLD at c8945d24634a73f56b369b87f2cab39a033474be. The broad historical S2 push filter also triggered run 43554155507 on the new S3 SHA, which correctly rejected S3 additions as unreviewed S2 drift. R1 narrows this historical workflow to its own file and pins its checkout to S2. No audit condition disabled; S3 remains the current candidate gate, and rechecks S2 at the tested SHA. No runtime changes or hosted approval.
