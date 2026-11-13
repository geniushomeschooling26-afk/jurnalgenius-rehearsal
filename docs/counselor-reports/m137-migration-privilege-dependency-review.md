# M-137 — Migration, privilege and dependency security review

**Status: VERIFIED PASS_REVIEW_ONLY / BLOCKED. Staging/Production BLOCKED.** [GitHub Actions #43166689225](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43166689225), exact tested commit `55e16f82d62c28c63c7cb9beb80d18b587394903`: **all 3 jobs SUCCESS** — M-137 focused **6/6**, full offline **283/283**, Vite **127 modules**, one Vercel function, synthetic Chromium **9/9**, actual M-137 PostgreSQL/PostgREST **3/3**, read-only catalog **25 function boundaries and 19 RLS/browser ACL tables**, M-136 **3/3**, all prior Docker regressions PASS, disposable cleanup reported. **PASS_REVIEW_ONLY / BLOCKED**, not a release approval. This milestone inventories and verifies blockers. It does NOT create or install a deployable migration, change hosted flags, access school data, or approve any release gate. PR #3 Draft, M-095 writer 0/10, M-090 archive 0/14.

## Material findings

1. **P0 SESSION_RPC_REVOKED:** the actual default `makeStaffSessionStore` still invokes the four M-047 invoker RPCs. M-105 intentionally revokes EXECUTE plus table/column grants on identity, sessions and scope. M-117/M-133 OIDC routes import this store; synthetic browser or mocked callback success does not prove composed DB login/logout. Do not regrant old raw DML or M-047 invokers. M-138 should implement restricted private session lifecycle, and update server contract with real composed signed callback/login/logout proof.
2. **P0 OIDC_DIRECTORY_MISSING:** the OIDC callback calls `m117_lookup_active_staff_by_oidc_subject(text)` but no corresponding SQL definition exists in reviewed migrations or fixtures. Implement exact normalized issuer/subject lookup, active admin identity, provisioning boundary; no browser-asserted staff ID/role.
3. **P0 ATTEMPT_RAW_PRIVILEGES:** M-045 invoker attempt functions require raw service_role SELECT/INSERT/DELETE on the attempt table, including PKCE verifier. Review a restricted owner and private table/atomic consumption instead of raw access. Current disposable-only implementation is not a hosted design approval.
4. **P0 MIXED_FIXTURES_AND_HOLD_ARGUMENTS:** M-047/M-049/M-059/M-082 and later mixed fixtures contain synthetic rows, grants, old experimental writers, hold parameters or test probes. M-124 includes synthetic category grants and uniqueness index; M-126 seeds gates/scopes; M-129 contains test grant mutator. M-136 separate test operator controls must never be hosted. Do not copy fixture files into supabase/migrations. Reconcile server payload signatures when removing p_hold_ms.
5. **P0 HOSTED_ACL_AND_ALL_WRITERS:** effective inherited table/column privileges, RLS/default grants, exposed schemas, source writers, former deployments and real ingress still unverified. Existing fourteen baseline migrations are not proof of installed school schema. M-095/M-090 remain 0/10 and 0/14.
6. **Dependency security:** collect actual full and omit-dev npm audit JSON, validate schema/counts/exit, identify locked affected versions, direct/transitive dependencies and suggested fixes. No automatic fix. Omit-dev evidence does not excuse vulnerable build/CI tooling.

## Ordered design plan, not an executable migration pack

The machine-readable [review manifest](../../tests/fixtures/m137-migration-privilege-review.json) records every existing migration and every M-series SQL fixture, Git blob fingerprints and classification. A changed SQL input requires explicit inventory review. Existing migrations are a baseline; design references, mixed fixtures and historical experiments are not deployable migrations.

BASE → AUTH → SCOPES → RESTRICTED_OWNERS → GUARDED_RPCS → BARRIER → REHEARSAL → HOSTED_ACCEPTANCE.

Before new SQL: confirm isolated project and complete history, extensions/role memberships/default ACL, existing data constraints and identity duplicates. Design private auth/attempt lifecycle, explicit scope provisioning and backfill, then restricted owner/privilege transitions under closed ingress. Review every exact function signature, security definer owner/search_path, RLS policy and effective table/column privilege. Install independent default-closed barrier only in separately approved synthetic target. No test seeds, hold arguments or helper controls. A source migration plan is not a migration file.

## Disposable proof and rollback

M-077 first completes all M-136 and M-122 regressions. M-137 then installs the old M-045 fixture into the SAME isolated disposable DB only, reloads PostgREST, runs read-only catalog assertions (25 function boundaries, 19 RLS/browser-grant checks, restricted roles and lock-only policies, raw identity DML denial and closed barrier), and three real HTTP tests against actual stores. Expected blockers are asserted rather than hidden by test mocks. Record actual effective source ACL matrix, preserve thirteen synthetic archives.

Rehearse future clean pack from a fresh disposable baseline (not this mixed-fixture regression DB); run forward and failed-transaction/rollback proof with no school data. Close ingress and HTTP barrier first, close DB control and drain source transactions; revoke pilot sessions via separately authorized restricted lifecycle, verify gates/audits and keep control closed during compatible application rollback. Never restore raw DML, M-047 invokers or drop audit history. No executable hosted rollback or migration approved here.

## Verification plan and observed result

Six new offline contracts, full 283/283 QA, Vite build and one function, Chromium 9/9, full existing Docker regression plus M-137 actual 3/3 HTTP and read-only catalog proof. CI obtains fresh npm registry evidence for full and omit-dev; malformed audit/error fails the review step, actual advisories are reported and keep release blocked. No npm audit fix --force.

M-132 MIGRATION_AND_PRIVILEGES remains source_observed, not remediated; five other findings source-remediated/hosted-pending and all eight still block hosted release. Next M-138 restricted OIDC directory/session/attempt lifecycle with real composed proof; then clean migration pack design and dependency remediation based on exact audit evidence. Approved parent PDF/XLSX and submitted counselor automatic inclusion unchanged.

## Observed exact-SHA evidence

[GitHub Actions #43166689225](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43166689225), exact tested commit `55e16f82d62c28c63c7cb9beb80d18b587394903`: **all 3 jobs SUCCESS** — M-137 focused **6/6**, full offline **283/283**, Vite **127 modules**, one Vercel function, synthetic Chromium **9/9**, actual M-137 PostgreSQL/PostgREST **3/3**, read-only catalog **25 function boundaries and 19 RLS/browser ACL tables**, M-136 **3/3**, all prior Docker regressions PASS, disposable cleanup reported. **PASS_REVIEW_ONLY / BLOCKED**, not a release approval.

The first Actions run passed all three jobs. Catalog assertions confirmed 25 exact function boundaries (including four revoked M-047 wrappers and private definer owners) and 19 RLS/browser ACL tables. Real HTTP verified M-045 atomic single consumption and raw verifier exposure, all four legacy session calls denied, missing M-117 lookup 404/PGRST202 and accessible restricted M-112 resolver. The result is an observed incompatibility, not a repair. All 13 synthetic archives preserved.

[Exact disposable source ACL matrix](m137-disposable-catalog-evidence.json): all nine source tables allow SELECT to service_role; **counselor_reports alone still allows direct INSERT and UPDATE**, the other eight have no effective direct INSERT/UPDATE/DELETE/TRUNCATE. No blanket claim that all ten writer surfaces or all RPCs are safe. Hosted role inheritance/default ACL and deployment isolation still require evidence.

### Actual npm registry advisory triage

[Normalized advisory evidence](m137-dependency-audit-evidence.json), captured in Actions on the exact tested SHA. Full report: **8 packages (5 high, 2 moderate, 1 low)**; all affected locked nodes dev-only. Omit-dev: **0**. Advisory counts are package-level npm findings, not eight distinct CVEs.

| Package | Locked version | Severity | Dependency | npm fixAvailable |
| --- | --- | --- | --- | --- |
| @babel/core | 7.29.0 | low | transitive | true |
| baseline-browser-mapping | 2.10.32 | moderate | transitive | true |
| browserslist | 4.28.2 | high | transitive | true |
| esbuild | 0.21.5 | moderate | transitive | vite 8.3.8; major=true |
| nanoid | 3.3.12 | high | transitive | true |
| postcss | 8.5.15 | high | transitive | true |
| source-map-js | 1.2.1 | high | transitive | true |
| vite | 5.4.21 | high | direct | vite 8.3.8; major=true |

Use a separate reviewed dependency change: first evaluate non-major transitive resolution (Babel, baseline-browser-mapping, Browserslist, Nanoid, PostCSS and source-map-js) against actual advisory ranges. Vite/esbuild require a compatible bundler path; npm suggests Vite 8.3.8 (major). Confirm Node 24/plugin React compatibility, build output, Vercel function budget and browser/Docker regressions; rerun both audits. Do not blindly force upgrade or infer deployment safety from omit-dev 0. No dependency files changed in M-137.

**Next M-138:** restricted private OIDC directory/session/attempt lifecycle, including real signed callback and logout against composed disposable PostgREST. No restoration of M-047 invoker or raw DML privileges. Clean reviewed migration pack and separate forward/rollback rehearsal remain pending, not an accomplished rehearsal of hosted migrations.
