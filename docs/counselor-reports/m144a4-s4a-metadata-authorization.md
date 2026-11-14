# M-144A4-S4A — Hosted metadata-only authorization package

**Decision: PENDING_EXPLICIT_AUTHORIZATION / hosted BLOCKED.** This source-only package does not authorize any hosted read, even a public metadata GET. No hosted Supabase, Vercel, production, migration, login, deployment or writer action has been performed or is permitted in S4A.

## Immutable baseline

- Runtime tested candidate: `f47ec589dcbd85106fc1ee706098890271e1cc00` (4/4 workflows, 9/9 jobs).
- S3 evidence closure: `7377acd9d666d401aad1fdec96f7fe2b6ee7433a`, tree `2136cb0605335be2d1934b47bc330deae15ef3eb`; source-only run 43554235266 job 132323344671 PASS; historical S2 run 43554235299 job 132323344999 PASS.
- This successor adds only six files. Historical S3 source auditor is re-run in a detached worktree at its own SHA. Its exact delta restriction remains intact. No prior manifest, workflow, runtime, lockfile, migration or release gate is edited.
- Exact target: staging `jbalmcdlclnipljkurpe`; excluded production `qsrkbfxhlhmwsekwcxkx`. Provider `https://jbalmcdlclnipljkurpe.supabase.co`; exact Preview origin `https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app`. These are pinned proposed targets, not verified hosted identity or current configuration.

## Named approval and time window

The tracked [request template](../../tests/fixtures/m144a4-s4a-authorization-request.json) is intentionally PENDING, with all people, authorization references and timestamps null. The previous metadata authorization is expired and cannot be reused. Obtain a **new** explicit, signed, independently verified approval through an established trusted channel outside this repository before any S4B hosted action.

Three different named people with distinct authenticated principal IDs: owner (authorizes exact scope), security reviewer (independently reviews isolation and least privilege), staging operator (acknowledges read-only execution and stop conditions). Each approves the same canonical SHA-256 scope digest, bound to new request UUID, both candidate SHAs, exact staging/production-excluded target, organization/team/project binding, full operation allowlist, named roles, creation time, UTC start/end and external authorization/read-capability references. Record signed evidence references and verify signatures/identity/authority externally; a JSON field or opaque UUID is not an authenticated approval. Do not commit names or actual approval records to this repository. No actual identities are invented.

Proposed maximum window: 60 minutes, explicit canonical UTC timestamps with millisecond precision, start inclusive/end exclusive. Request creation and signatures no more than 24 hours before start; signatures after creation and no later than start. Fresh revocation status from the independent authority required before each operation (maximum 5 minutes old, not future, after all approvals). No auto-extension, historical signature reuse, overlapping substitution or self-approval. If window expires, stop and request a new signed package. These bounds are conservative policy choices, not already approved hosted timings.

The organization ID and Vercel team/project IDs are currently unknown and intentionally null. Owner must bind exact values in the external approval before access; metadata checks verify those approved values. No guessing, no list-all-projects discovery, no production/organization-wide enumeration.

## Permitted future metadata scope: gates 1–6 only

The [policy](../../tests/fixtures/m144a4-s4a-authorization-policy.json) defines these eleven operations. REVIEW means consume only a redacted, least-privilege control-plane summary supplied by an approved operator or reviewer; it does not authorize raw management API calls, a secret-bearing settings endpoint, or downloading environment exports. GET means a future unauthenticated HTTPS GET to the exact public endpoint only, no headers containing credentials, body, query, fragments, redirects, alternate origins or method override. No transport is implemented here.

- G1 / `approval_record` — REVIEW, external_signed_approval, resource `approved_request_record`. Required facts: scope_bound, named_independent_approvals, window_current, revocation_checked, read_only_capability.
- G2 / `project_identity` — REVIEW, redacted_control_plane_summary, resource `exact_staging_project_identity`. Required facts: project_ref_match, organization_id_match, not_production, project_status_reviewed.
- G2 / `project_isolation` — REVIEW, redacted_control_plane_summary, resource `staging_isolation_attestation`. Required facts: synthetic_only_attested, no_replica, no_production_connections, no_external_production_integrations.
- G3 / `preview_identity` — REVIEW, redacted_control_plane_summary, resource `exact_preview_deployment_identity`. Required facts: team_id_match, project_id_match, origin_exact, branch_match, candidate_sha_match, preview_not_production.
- G3 / `preview_isolation` — REVIEW, redacted_control_plane_summary, resource `preview_ingress_and_history`. Required facts: access_protected, no_production_alias, old_deployments_isolated, no_unapproved_ingress.
- G4 / `oauth_settings` — REVIEW, redacted_control_plane_summary, resource `oauth_registration_summary`. Required facts: oauth_enabled_reviewed, public_client, token_auth_none, exact_single_callback, consent_path_match, scope_openid, restricted_signup, dynamic_registration_off.
- G5 / `oidc_discovery` — GET, public_exact_provider_metadata, resource `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/.well-known/openid-configuration`. Required facts: issuer_exact, authorization_endpoint_exact, token_endpoint_exact, jwks_uri_exact, rs256_supported.
- G5 / `oauth_discovery` — GET, public_exact_provider_metadata, resource `https://jbalmcdlclnipljkurpe.supabase.co/.well-known/oauth-authorization-server/auth/v1`. Required facts: issuer_exact, authorization_endpoint_exact, token_endpoint_exact, public_client_supported, pkce_s256_supported.
- G5 / `public_jwks` — GET, public_exact_provider_metadata, resource `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/.well-known/jwks.json`. Required facts: public_keys_only, rs256_key_available, kid_unique, public_fingerprints_reviewed.
- G5 / `signing_rotation` — REVIEW, redacted_control_plane_summary, resource `active_signing_and_rotation`. Required facts: active_rs256, active_kid_match, pin_overlap_reviewed, cache_rotation_reviewed.
- G6 / `environment_alignment` — REVIEW, redacted_control_plane_summary, resource `preview_environment_alignment`. Required facts: provider_origin_match, app_origin_match, issuer_endpoints_match, client_id_match, public_browser_bindings_match, runtime_vite_bindings_present, secrets_server_only, secrets_staging_bound, secret_presence_reviewed, browser_secret_absent, writer_flags_unset, current_flags_reviewed_no_changes.

Gate 1 must be verified by an independent approver before any hosted read. Recheck exact approved identity and window for every operation. Read one operation at a time in gate order; stop immediately on mismatch, unavailable evidence, unexpected response or revoked/expired approval; never skip to a later gate. Gate 2 project/isolation and gate 3 Preview identity/isolation must be established before OAuth/discovery/configuration reviews. Provider discovery/JWKS may contain public metadata only; active signing configuration must be confirmed separately from discovery support. Gate 6 checks redacted current configuration, not planned flags applied. Compare current facts to S3 proposal and report mismatch without fixing anything.

Gates 7–13 (provisioning, database, Data API/catalog review requiring separate scope, actual login, teacher/counselor regression, rollback) remain excluded. No SQL even SELECT, no RPC, login, token exchange, user/client creation, session revocation, auth/key/config changes, migrations, deployments, or data writes. No raw secret values, API keys, tokens, cookies, user records, environment export, or school data. Public JWKS fingerprints only; no private key. If read-only capability cannot be independently established, use no connector/CLI/API fallback; mark UNAVAILABLE and stop.

## Redacted evidence schema

Only structured records: schema version, approved request UUID and scope digest, exact staging target and candidate SHAs, operation ID/gate, canonical UTC observation timestamp, independent reviewer principal ID, opaque UUID for externally retained redacted artifact, MATCH/MISMATCH/UNAVAILABLE status, ordered allowlisted fact IDs and statuses, optional public-key SHA-256 fingerprints for public_jwks only. No free-form notes, raw response, secret, actual user data or credential. Fingerprints are lowercase 64 hex; record 1–20 distinct public fingerprints for a matching JWKS result. Each fact must match before overall MATCH; mismatch/unavailable forces STOP. External evidence review is mandatory; records are not self-authenticating and never flip hosted gates automatically.

The source validator checks structure, exact target, scope binding, named distinct roles, UTC window, freshness, exact operation and evidence schema. Hypothetical synthetic records can pass structural checks but **never** return hosted access authorization. No real authorization is accepted by CLI, CI, committed template or runtime. Actual S4B requires independent authentication of signatures and revocation, a separately approved execution decision, and verified least-privilege read mechanism. CI receives no hosted secrets, installs no packages, and has no hosted transport.

## Stop conditions

- missing_or_expired_approval
- revoked_or_unverifiable_approval
- wrong_project_org_team_or_origin
- production_or_replica_binding
- real_data_or_personal_identity
- unknown_operation_or_method
- read_only_capability_unproven
- redirect_or_unapproved_endpoint
- secret_or_raw_sensitive_response
- metadata_mismatch_or_unavailable
- unexpected_write_or_session
- writer_flag_or_access_detected
- authorization_window_closed

On stop: cease reads, do not retry with broader credentials or alternate target, redact any accidental sensitive response without storing raw data, report sanitized reason and request ID to the owner/security reviewer, keep all release flags false. No corrective hosted change is in scope.

## Decision

Hosted gates 0/13, negative hosted tests 0, stagingReady=false, productionReady=false, activateWriters=false, approvedHostedDeployment=false, hostedConfigurationChanged=false, hostedAccessAuthorized=false. Next: obtain explicit named approvals and time-bound authorization externally; only then consider S4B separately. This file is not an approval request submission or permission to access hosted.
