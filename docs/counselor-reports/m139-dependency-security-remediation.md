# M-139 — Controlled dependency security remediation

**VERIFIED TECHNICAL PASS; npm full and omit-dev 0/0; staging/Production BLOCKED.** [GitHub Actions #43173820731](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43173820731), exact tested commit `3e3b61de9e9dabfec4716d8b9daf2410696cfb92`: **all 3 jobs SUCCESS** — M-139 focused **6/6**, full offline **295/295**, full npm audit **0**, omit-dev **0**, Vite 7.3.8 **123 modules**, one Vercel function, synthetic Chromium **9/9**, M-138 actual PostgreSQL/PostgREST **5/5**, M-137 **3/3** and catalog review, M-136 **3/3**, all prior disposable regressions PASS; Docker cleanup reported. No hosted deployment, school DB, flag, report or permission changes.

## Evidence and design

M-137/M-138 observed 8 npm package findings (5 high, 2 moderate, 1 low), all dev-only, omit-dev 0. M-139 candidate resolution [Actions #43173327633](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43173327633) on 1f473426fbc6ecaf608f38a89bacafa91ecbe106 ran Node 24/npm, generated the lock using npm registry metadata and npm install/update --package-lock-only --ignore-scripts, verified npm ci --ignore-scripts, full/omit-dev audit 0/0, and Vite build (123 modules). No forced audit fix, no lifecycle scripts, no deployment. The generated lockfile was recovered verbatim from the marked CI output and checked against baseline runtime metadata; every package has npm registry resolved URL and SHA-512 integrity. React/React DOM and all runtime nodes unchanged. Vite 7 selected rather than npm's proposed Vite 8 major because existing plugin-react 4.7.0 declares Vite 7 peer compatibility; both direct dev dependencies exact-pinned.

| Package | Before | Candidate |
| --- | --- | --- |
| vite | 5.4.21 | 7.3.8 |
| esbuild | 0.21.5 | 0.28.2 |
| browserslist | 4.28.2 | 4.29.5 |
| nanoid | 3.3.12 | 3.3.20 |
| postcss | 8.5.15 | 8.5.32 |
| source-map-js | 1.2.1 | 1.2.2 |
| baseline-browser-mapping | 2.10.32 | 2.11.36 |
| @babel/core | 7.29.0 | 7.29.13 |

Lock graph: 51 existing version changes, 6 added development nodes, 0 removed, 5 unchanged runtime nodes. See [machine-readable manifest](../../tests/fixtures/m139-dependency-security.json). Extra changes are related Babel/browserslist and esbuild platform packages; no runtime update. Vite config unchanged, Node 24 unchanged. Candidate build 123 modules (previous Vite 5 build 127; bundler output may differ, not by itself a regression).

## Committed-lock verification plan

Strict gate reads actual full and omit-dev npm audit v2 JSON and actual exit codes; rejects any finding including low or malformed evidence. Historical M-137 review remains BLOCKED regardless. New source-only lock contract verifies exact pins, unchanged runtime entries, registry integrity, release gates. Six focused tests, target 295 total, Vite build, function budget, both default-OFF and Preview Chromium suites and all M-077 disposable PostgREST regressions including M-138. No automatic upgrade or rollback of auth/database permissions.

Audit 0 is advisory evidence at a particular date and lockfile, not absolute security. Playwright is separately installed pinned disposable CI tooling, not app dependencies; GitHub Actions/runner supply chain not covered by this npm audit. Real hosted deployment and Windows/local dev-server behavior not verified. All eight M-132 findings remain, 0/10 writer and 0/14 archive, PR #3 Draft. Next M-140 residual counselor_reports direct INSERT/UPDATE and legacy writer boundary, then clean migration pack and rehearsal. No report design change or publication.

## Final exact-SHA evidence

[GitHub Actions #43173820731](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43173820731), exact tested commit `3e3b61de9e9dabfec4716d8b9daf2410696cfb92`: **all 3 jobs SUCCESS** — M-139 focused **6/6**, full offline **295/295**, full npm audit **0**, omit-dev **0**, Vite 7.3.8 **123 modules**, one Vercel function, synthetic Chromium **9/9**, M-138 actual PostgreSQL/PostgREST **5/5**, M-137 **3/3** and catalog review, M-136 **3/3**, all prior disposable regressions PASS; Docker cleanup reported.

[Normalized final audit evidence](m139-dependency-audit-evidence.json) contains actual npm report counts, both exits 0, exact tested SHA, package version transitions and graph checks. Strict gate `PASS_DEPENDENCY_ADVISORY_GATE`, decision BLOCKED; all five runtime nodes unchanged. Both Chromium builds used Vite 7.3.8 and 123 transformed modules. One Chromium download endpoint timed out after 30 seconds; installation recovered, both browser suites passed without source changes. M-138 signed OIDC callback/session lifecycle, earlier catalog/privilege and maintenance barrier checks and all prior disposable regressions passed; cleanup reported. The candidate generator is read-only CI, not a dependency-update deployment mechanism. The final diff versus M-138 includes only dependency files, CI, contracts, review fixture and documentation. No application source, SQL or report layout changes.

M-139 closes the eight previously reported npm package findings in the tested app lockfile, not every possible security risk. Audit evidence is date-scoped; separate Playwright/CI tooling and Windows/local behavior are outside this audit. All release gates remain closed. Next M-140 residual counselor raw DML and legacy source writer boundaries, then clean migration pack rehearsal.
