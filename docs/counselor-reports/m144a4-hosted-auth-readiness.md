# M-144A4-S1 — Hosted staging authentication readiness (source-only)

Decision: **BLOCKED for hosted staging and production**. A source-only audit is not hosted authorization, hosted verification, deployment approval, migration approval or writer enablement.

## Frozen evidence and target

- Immutable rehearsal-tested SHA: `f3b157eab99a2df1807330da841e5382ce89ba85`; S2A 43549220646, S3F 43549220599, full regression 43549220629; 3/3 workflows, 8/8 jobs.
- Evidence-only closure: `3905083f94d638fe4a5706229cec55187d43c809`. See [M-144A3-S3G](m144a3-s3g-final-candidate-regression.md).
- Target staging ref: `jbalmcdlclnipljkurpe`; excluded production ref: `qsrkbfxhlhmwsekwcxkx`.
- Source-pinned provider: `https://jbalmcdlclnipljkurpe.supabase.co`; source-pinned Preview origin: `https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app`. These are a proposed target contract, **not a statement that the current hosted project or deployment is verified**.
- Prior [M-144A hosted metadata evidence](m144a-hosted-metadata-evidence.md), dated 2026-11-13, is historical. It reports 14/14 baseline SQL history matches and a synthetic-only owner attestation, but no reviewed candidate roles/schemas or m143 public RPC installed. Control-plane Data API exposed-schema evidence, external integrations and Preview ingress were unresolved. Previous metadata-only authorization was time-limited; obtain renewed explicit approval and scope/window before any further hosted read. Do not infer approval from this document.
- M-144B1/B2 disposable portability/backup results do not prove hosted database application. No actual school data or hosted secret values in this audit.

## Exact proposed authentication contract

Supabase OAuth 2.1 is documented as beta; confirm current hosted capability rather than assuming it from the GoTrue image. See official [OAuth server setup](https://supabase.com/docs/guides/auth/oauth-server/getting-started), [OAuth flows](https://supabase.com/docs/guides/auth/oauth-server/oauth-flows), and [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys).

| Property | Required proposed value |
| --- | --- |
| Site URL | `https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app` |
| Authorization UI | `/oauth/consent`, login entry `/auth/staff-login` |
| OIDC issuer | `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1` |
| Authorization endpoint | `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/authorize` |
| Token endpoint | `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/oauth/token` |
| JWKS | `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/.well-known/jwks.json` |
| OIDC discovery | `https://jbalmcdlclnipljkurpe.supabase.co/auth/v1/.well-known/openid-configuration` |
| OAuth metadata | `https://jbalmcdlclnipljkurpe.supabase.co/.well-known/oauth-authorization-server/auth/v1` |
| Registered redirect URI | `https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app/api/admin/staff-oidc/callback` (exactly one; no wildcard, production or localhost) |
| Client | Public, token authentication method `none`, one matching registered client ID |
| Flow | Authorization code, response type code, PKCE S256, state and nonce required |
| Scope | `openid` only |
| Signing | RS256 only for this frozen JurnalGenius verifier; no HS256/ES256 fallback |
| Registration | Dynamic registration disabled; restricted synthetic admin provisioning only |

Public client choice matches the existing server code exchange (client_id plus code_verifier, no client secret). Actual hosted discovery, OAuth settings, signing key and client registration must be reviewed in an explicitly authorized window. If the active signing key differs, do not rotate hosted keys as part of metadata inspection. Review effects on all existing clients/Data API, key overlap, JWKS cache propagation, rollback and revocation separately. Pin only reviewed public RSA verification keys with matching kid and key material; never include private key or JWT secret, and never trust a key supplied by the browser or token.

## Environment contract (proposal, not applied)

See `tests/fixtures/m144a4-hosted-auth-readiness.json` for exact machine-checked names/values. All changes are currently unapproved and must remain unapplied.

| Scope | Names / requirements |
| --- | --- |
| Platform | `VERCEL_ENV` platform-managed Preview only; isolated, exact origin and branch; never Production |
| Server public metadata | `SUPABASE_URL`, `JG_STAFF_OIDC_APP_ORIGIN`, `JG_STAFF_OIDC_ISSUER`, `JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT`, `JG_STAFF_OIDC_TOKEN_ENDPOINT` match the exact staging contract |
| Server proposed flags | `JG_STAFF_OIDC_MODE`, `JG_STAFF_OIDC_REPEAT_CONSENT_MODE` = preview only in a separately approved auth window |
| Server metadata bindings | `JG_STAFF_OIDC_CLIENT_ID` matches public client ID, `JG_STAFF_OIDC_PINNED_JWKS_JSON` reviewed public RS256 keys (server pin) |
| Server secrets | `SUPABASE_SECRET_KEY` bound to staging only; `JG_STAFF_MASTER_CSRF_SECRET` >=32 chars; record existence/scope only, not values |
| Browser proposed flags | `VITE_JG_ACADEMIC_AUTH_UI_MODE`, `VITE_JG_STAFF_OIDC_UI_MODE`, `VITE_JG_STAFF_STUDENT_UI_MODE`, `VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE` = preview only in approved auth window |
| Browser metadata | `VITE_JG_ACADEMIC_AUTH_PROVIDER`, `VITE_JG_ACADEMIC_AUTH_APP_ORIGIN`, `VITE_JG_ACADEMIC_AUTH_CLIENT_ID` exact staging provider/origin/client |
| Browser key | `VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY` publishable staging key only; no service-role, secret key, CSRF secret, private key or tokens in VITE variables |

Do not activate unrelated student, teacher, counselor/report, master, legacy or clean DB writer surfaces. In the initial authentication-only proposal, student cutover, mutation, list/read/bootstrap modes and master cutover are held unset, as are the clean/legacy modes listed in the fixture. This is a hold policy, not a runnable configuration today: see P0 landing blocker. Any additional mode not listed in the planned allowlist requires separate review; no global authorization by feature-flag name alone.

## P0 source findings and blocking actions

1. **Hosted authorization and metadata absent.** Renew owner/security-reviewer/staging-operator approval, confirm current exact project and isolation, synthetic-only inventory, no production/replication/deployment/Google or webhook coupling, and current OAuth settings. Historical attestation is not a live verification.
2. **Auth-only landing coupled to mutation.** `staffOidcPreviewRoutes.js` returns `/staff-preview/students`. `staffStudentBootstrapM130.js` requires `JG_STAFF_STUDENT_MUTATION_MODE=preview` as well as cutover/read/list/bootstrap modes. The prior S3F actual-provider test used a synthetic verified-session landing; this is not proof the real student landing works with writers off. Do not enable mutation to make login appear functional. Next source-only implementation should introduce a narrow auth-only landing/session-status surface or an equivalently reviewed read-only separation, keep real session revocation, and prove Chromium first/repeat/logout plus no student mutation/API access while writers remain disabled. Re-run all relevant CI on the new candidate. Review VITE flag coupling and no route overlap with existing teacher/counselor flows.
3. **Hosted M-138 database acceptance missing.** The OIDC callback uses M-138 attempt creation/consume, staff lookup, and session store RPC. Historical hosted baseline did not have the reviewed candidate private auth roles/functions. Require separately approved M-144B staging migration/candidate schema acceptance, exact migration history and live catalog/ACL/role/privilege review, Data API exposed schema proof, no browser raw access or private schema exposure, synthetic-only verification, rollback/recovery evidence, before any actual hosted login test. Session/attempt writes are necessary auth lifecycle operations; they are not authorization to activate academic data writers.
4. **Exact hosted issuer binding requires rehearsal hardening/review.** Browser provider and app origin are pinned. Current server config requires staging SUPABASE_URL, but accepts configured HTTPS issuer and same-origin authorize/token endpoints; this alone does not establish exact staging issuer. Require exact provider /auth/v1, exact endpoint paths, exact app origin, identical public client ID and reviewed RS256 JWKS; fail closed on cross-project or origin/path mismatch. Test against foreign origins before hosted authorization. Preserve loopback-only synthetic provider support through explicit CI fixture guards, not relaxed hosted rules.

## Future metadata-only and staged acceptance gates

All 13 entries in the machine-readable plan are **false, evidence null**. No hosted calls have been made by M-144A4-S1.

| Gate | Evidence required before marking it verified |
| --- | --- |
| 1. Renewed metadata-only authorization | Named approvals, exact project, scope, start/end window, no-write and production exclusion |
| 2. Target identity/isolation | Exact project/org, region and healthy status; synthetic-only/non-replica attestation and independent isolation metadata, no production or external links |
| 3. Preview origin/deployment isolation | Exact Preview origin/project/branch and access controls; no production alias; historical deployments cannot bypass off flags |
| 4. OAuth registration/settings | Redacted settings and exact public client registration, redirect, consent path, restricted signup and dynamic registration off |
| 5. Discovery/RS256/JWKS | Exact issuer/endpoints, active signing algorithm and key IDs/public fingerprints; no private key; reviewed rotation and cache plan |
| 6. Frontend/server alignment | Exact values for nonsecret bindings; compare client ID; secret presence, scope and isolation only; no secret values in browser or logs |
| 7. Synthetic identity provisioning | Separately authorized synthetic academic admin, immutable provider issuer+subject mapped to active authoritative staff directory; never authorize by email, token role or user-editable metadata |
| 8. Baseline/candidate DB readiness | Fresh migration history/checksum/catalog and candidate M-138 RPC evidence after separately approved staging DB step |
| 9. Data API/ACL/RLS | Actual exposed schemas allowlist, effective grants and RLS, private schemas unexposed, service role server-only, no raw browser DML |
| 10. Auth-only landing/writer isolation | New rehearsal candidate, actual UI/browser proof, auth-only status/logout, all academic writer flags off, student mutation endpoints fail closed |
| 11. Hosted auth runtime | Separate approved window, synthetic first login, consent, logout, repeat login with new session, replay/nonce/state/PKCE/issuer/audience/signature/foreign ID/denial tests, M-138 session revoke; no real users |
| 12. Teacher/counselor staging regression | Existing no-email credential paths and scoped sessions unchanged, login/logout plus denied access; no migration of these accounts to Supabase email |
| 13. Rollback/recovery/operator review | Named operators, tested restoration of prior configuration, auth flag OFF, no active unwanted sessions, backup/recovery, redacted evidence, and independent review |

Gates 1–6 can be planned for a renewed metadata-only window; no login, provisioning, settings changes or DDL in that window. Gates 7–13 include further separately authorized actions and cannot be inferred from metadata. Even after hosted-auth acceptance, M095 writer and M090 archive release gates remain independent.

## Controlled cutover and rollback (not execution authorization)

- Before a later approved staging-only window: record tested SHA, candidate DB state, rollback baseline, exact flags, reviewed auth settings, secret presence/scope and operator identity. Verify no production project, alias, webhook, real users or school data.
- Keep all application writers off. Enable only the separately reviewed authentication flags in the exact Preview environment, with a synthetic allowlisted admin. First verify default-OFF behaviour and fail-closed endpoints; exercise real login, repeat consent and logout. Stop immediately if origin, identity, database, key or writer guard mismatches.
- Rollback: switch auth Preview flags back to OFF in a separately authorized configuration change, restore reviewed prior Preview configuration using the approved mechanism, invalidate/revoke only synthetic application sessions and provider grants as applicable, verify denied callback/replay and no writer effects, recheck teacher/counselor login. Do not use shared credentials or production fallback; no destructive signing-key or schema change without separate approval.
- Capture only redacted timestamps, candidate SHA, CI IDs, status codes/markers, public key fingerprints, counts and decision; never record passwords, tokens, raw cookies, secret values, school data or provider subjects tied to real people.

## CI source-only gate

`scripts/m144a4-hosted-auth-readiness.mjs` validates the strict plan, actual browser configuration function, current unresolved source blockers, legacy M-144A gate and protected Git objects against the immutable tested SHA. It compares full server/src/db/supabase trees plus package and deployment configuration, prior CI and locked auth evidence assets. No npm install, Supabase connection, deployment, HTTP requests, secret access or data mutation is required. The dedicated GitHub Actions workflow checks the exact rehearsal branch, clean checkout, tests and fail-closed `--require-ready` exit 2. A passing source audit means the HOLD is enforced.

## Decision

`stagingReady=false`, `productionReady=false`, `activateWriters=false`, `approvedHostedDeployment=false`, `hostedConfigurationChanged=false`.

Next: M-144A4-S2 — source-only auth-only landing and exact issuer/origin binding rehearsal, then new regression evidence; request renewed metadata-only hosted authorization separately when needed. Do not modify original repository, hosted Supabase, deployment or production in S1.
