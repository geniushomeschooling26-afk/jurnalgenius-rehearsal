# M-144C-R1 final evidence and production release roadmap

Decision: FINAL PASS DISPOSABLE EVIDENCE / PRODUCTION BLOCKED. Tested R1 a2fda35eabfa35de6cf664e839fd4788bb90d090, tree 8aba23e1a1b5202d09f093514c9df1b9b72e7867, run 43571742292/job 132377403309, attempt 1, success; 14/14 source, 30/30 historical R0, 88 protected objects. R0 dbdf51dfa47a3ed146ac969bda78690af6d2fb7d, tree 617982f47df5ae3c57c52ef5776fc7e03bf9140d, run 43570621133/job 132373994720, 30/30, 83 protected. Runtime f47ec589dcbd85106fc1ee706098890271e1cc00, B3 closure 464350578b7777f561eb3a741db601a475f3649b. All seven R1 runtime markers verified in actual successful job logs:
- M144C_R1_AUTHORITATIVE_CHECKPOINT_CREATED
- M144C_R1_STALE_IDENTITY_CREDENTIAL_GRANT_HAZARD_PASS
- M144C_R1_MISSING_STALE_INCONSISTENT_CHECKPOINT_REJECTED
- M144C_R1_ATOMIC_FAILURE_QUARANTINE_PASS
- M144C_R1_OLD_ACCESS_DENIED_FRESH_SCOPE_PASS
- M144C_R1_FINAL_RECONCILIATION_PASS_HOSTED_BLOCKED
- M144C_R1_DISPOSABLE_CLEANUP_PASS

R1 is fixed synthetic deny-only recovery: source post-backup changes, external CI-local MAC checkpoint, exact archive/run/freshness binding, old identity/credential/grant/assignment hazard, reject invalid checkpoint, atomic rollback/quarantine, invalidate all three application session classes, old access denied, fresh unaffected scope, idempotence and cleanup. Changed credential accounts disabled rather than copying verifiers. No real password/KDF proof or authoritative school inventory completeness. No hosted access.

## Five remaining release phases (all BLOCKED)

### P1 — Independent authorization and metadata-only staging preflight
Prerequisites: fresh independent governance approval.
Gate IDs: renewed_metadata_only_authorization, target_project_identity_and_isolation, exact_preview_origin_and_deployment_isolation, hosted_oauth_registration_and_settings, discovery_rs256_jwks_and_rotation, frontend_server_config_alignment, owner_security_staging_authorization, target_project_role_default_acl_review, target_project_identity_and_organization, staging_not_production_or_replica, synthetic_only_inventory_attestation, preview_ingress_and_old_deployment_isolation, server_only_secret_binding_and_oidc_registration, approved_read_only_scope_and_window.

1. Obtain independent external reviewer and owner/operator signed exact scope, verified authority/read capability, fresh revocation check; no hosted access until valid.
2. Only then execute exact 11 R1 review/GET operations in approved window; verify synthetic isolated target, preview origin and old deployment isolation, OAuth/RS256/JWKS and environment alignment.
GO (future, evidence and independent approval required): All six metadata gates and applicable preflight evidence independently accepted; only request separate P2 scope.
NO-GO: Missing or expired approval, mismatch/unavailable metadata, real data/production coupling, unexpected access. Stop; no SQL, login, provisioning or deployment under metadata-only scope.

### P2 — Actual hosted database and application acceptance
Prerequisites: P1.
Gate IDs: synthetic_admin_provisioning_and_directory_mapping, baseline_and_candidate_db_readiness, api_role_acl_rls_and_exposure, auth_only_landing_and_writer_isolation, hosted_real_login_repeat_and_negative_acceptance, teacher_counselor_staging_regression, rollback_recovery_and_operator_review, backup_restore_and_history_comparison, real_oidc_and_staff_operator_enrollment, teacher_counselor_credential_delivery_revocation_recovery, real_hosted_p0_endpoint_scope_csrf_rate_audit, source_writer_legacy_cutover_inventory, baseline_history_and_schema_checksum_mapping, effective_role_acl_default_privileges_and_exposed_schemas.
All 26 exact auth-negative IDs in manifest. 
1. Obtain separate explicitly approved staging DB/provisioning/deployment/test/recovery scope; metadata approval cannot authorize it.
2. Isolate ingress; verify backup/history/ACL and approved 14 baseline/13 pack mapping; execute separately reviewed migration only on synthetic staging; verify effective exposure and rollback.
3. Enroll synthetic staff and no-email teacher/counselor; auth-only first/repeat/logout and 26 negatives; keep all writer holds; separate scoped P0 testing approval before any writer test; verify CSRF/rate/audit and legacy inventory.
4. Reconcile actual authoritative identities, credentials, grants, teacher/legacy/provider sessions and external cookie keys; verify recovery and actual ingress isolation.
GO (future, evidence and independent approval required): All seven remaining auth gates, five operational gates, two remaining preflight checks and 26 negatives independently accepted; no production authorization.
NO-GO: Unconfirmed revocation, scope leak, unknown migration/ACL, recovery mismatch, writer outside explicit approved scope. Quarantine, deny first, stop.

### P3 — Google Sheets and operational integration
Prerequisites: P2.
Gate IDs: actual_google_sandbox_oauth_exclusive_editors_and_grid, real_receiver_retry_reconciliation_and_capacity, host_scheduler_trigger_deadline_heartbeat_alerts, privacy_retention_rotation_and_disposal_approval.

1. Obtain isolated Google sandbox and scheduler approval; prove OAuth, exclusive editors, exact grid and receiver readback.
2. Prove lease/retry/reconciliation, ambiguous remote write recovery, capacity, hosted scheduler deadlines/heartbeat/alerts and secret lifecycle; approve privacy, retention, disposal and rotation.
GO (future, evidence and independent approval required): All four integration gates accepted; no raw school payload in evidence; no automatic backfill/slot reuse.
NO-GO: Partial/conflicting readback, unknown outcome, capacity full, unapproved retention or external production coupling. Stop admission; preserve source; no manual ACK.

### P4 — Final feature and security release acceptance
Prerequisites: P2, P3.
Gate IDs: legacy_bulk_html_dashboard_backfill_reprojection_decision, m095_all_writer_surfaces_live_approved, m090_all_archive_security_live_approved.
All 10 exact M095 writer IDs and 13 technical M090 IDs in manifest. 
1. Resolve legacy bulk/HTML/dashboard parity, backfill/reprojection decisions; prove all ten live writer surfaces and thirteen technical archive gates.
2. Obtain independent feature-specific go/no-go and staged rollout review. M090 explicitProductionApproval remains P5; do not claim its aggregate gate passed yet.
GO (future, evidence and independent approval required): Technical acceptance complete; operational M090/M095 aggregate approvals remain conditional on explicit production approval where their contracts require it. Request P5 approval; no production change.
NO-GO: Any unreviewed writer bypass, archive integrity drift, missing feature parity decision or missing approval. No legacy fallback.

### P5 — Production approval and controlled phased cutover
Prerequisites: P1, P2, P3, P4.
Gate IDs: production_operator_cutover_and_rollback_approval, explicitProductionApproval, m095_all_writer_surfaces_live_approved, m090_all_archive_security_live_approved.

1. Obtain distinct production operator/owner/security approval, exact scope, production backup/restore and rollback plan; independently verify all earlier gates including final aggregate M095/M090 approvals before cutover.
2. Only under separately authorized production scope: controlled migration/deployment, smoke tests and monitoring, deny-first rollback. Stage feature activation: auth/read-only; then master/academic/teacher; then counselor/archive; then Sheets/scheduler. Each has separate go/no-go and approved scope; keep others off.
3. If deferring Sheets or another feature, require a separate reviewed release scope and explicit dependency/hold contract; existing full-release prerequisites are not waived by this roadmap.
GO (future, evidence and independent approval required): All required gates and explicit production approval independently accepted; each phase separately authorized, monitored and reversible.
NO-GO: Any missing approval, unknown state, failed smoke or rollback, unexpected writer/session, data integrity or privacy concern. Stop, isolate and use reviewed rollback; no automatic promotion.

## Gate accounting and approval boundary
13 auth, 15 operational, 10 writer surfaces, 14 archive, 8 preflight, 26 auth negatives: all zero verified. Registers overlap; never sum into a progress percentage. P4 may complete technical evidence before production approval, but M090/M095 aggregate gates cannot be advanced prematurely; P5 verifies explicit final approvals before any change. Full rollout remains five phases; feature deferral requires separately reviewed scope, not an implicit waiver. All 24 held names and release flags preserved. Governance R1: independent reviewer and owner/operator, 30min window, 24h approval age, 120s revocation check, exact 11 operations, gates 7–13 excluded. No current hosted authorization even for public metadata GET.

## Remaining recovery gaps
- R1 synthetic fixed-scope checkpoint and CI-local HMAC do not establish authoritative production completeness
- Changed credential accounts disabled; actual credential delivery and reprovisioning unverified
- Teacher session invalidation proven only for synthetic DB fixtures
- Provider tokens, legacy sessions, in-flight callbacks and external cookie keys unverified
- Actual hosted ingress, PITR/RPO/RTO, and external Sheet reconciliation unverified
- Independent reviewer and actual authority/read capability unverified
Offline closure pins recorded historical evidence and source objects, not live external approvals or current platform state. CI only source audit; no repeat recovery, browser or Auth tests. Exact five additions; 98 protected objects. No production, hosted migration, deployment, writer activation, original repository or hosted service access.
