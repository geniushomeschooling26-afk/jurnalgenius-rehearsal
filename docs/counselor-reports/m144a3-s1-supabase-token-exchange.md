# M-144A3-S1 — Supabase Auth token exchange compatibility (local proof, CI pending)

Base eb7e771ea486e31f65c5f37764b0b52ceeb2a7ab, last tested runtime 4c5b4ba. Scope: source and disposable tests only; no hosted operations, no deployment, no writer activation, no production. Dashboard evidence proves a documentation-only push eb7e771 already caused automatic Vercel Preview deployment. Therefore do not update any Git ref, create a branch, or dispatch a workflow using the linked branch until operator-approved deployment isolation is proven. Unreferenced Git commit object is a review artifact, not a pushed branch or CI run. Do not assume a new branch is excluded from Vercel.

## Minimal change

staffOidcTokenExchange.js accepts a string whose lowercase equals bearer, without trimming or coercion. OAuth token_type is case-insensitive; Supabase OAuth response documents lowercase bearer. No alteration to bounded JSON, pinned endpoint, code/PKCE, one-use proof, signature RS256, issuer/audience/nonce/expiry, directory or session lifecycle. No dependency or migration changes. Source docs: https://supabase.com/docs/guides/auth/oauth-server/oauth-flows.

## Local synthetic evidence

Node 22.16.0; exact original Git blobs verified: parser f87f390898ffd9146ba7af52726e39208028cc8a; authorization flow 2377361fd0cde7b56b70e6f978ecbb2d429d040a; identity verifier 6db8da2526d691b89e6ca921cf603a02bd19c5db; session f52b8d2c134f2dcff62b7b40974a48dc60071ced. New parser blob b9e4516620e548ed950f4d8c1dbf2c5fc9ec8263, fixture 3995f85db6e9725467cf8098b4468830bf2867c4, test 9fb1d59fed318ba0017a617eedb96432155cbb68. Before: 4 pass, 3 fail (valid lowercase exchange, case variants, session issue). After: 7/7 pass, syntax pass. RSA-2048 test signing, actual modules, synthetic in-memory attempt/directory/session stores, injected Response, no provider network. Valid and malformed bearer values; signature, claims, response bounds, replay, endpoint, directory denial, opaque session one-use and revocation. No real Auth server proof. Do not interpret fixture as hosted login acceptance.

## CI plan

Existing six-job workflow receives one focused step running new 7 tests plus original M043/M044/M046/M047 tests, followed by unchanged 438-test offline QA, build and original PG16/PG17, recovery, M077 and Chromium jobs. This candidate has not run on GitHub Actions; only local focused tests passed. Require a verified CI-only route (for example a separately authorized isolated repository without Vercel integration or an operator-verified no-deploy branch policy) before any push. Never rely on a commit message to prevent deployment. Do not modify Vercel as part of S1.

M144A3-S1 LOCAL_PASS_CI_PENDING; hosted acceptance blocked; S2 login/consent and S3 real disposable Auth integration remain pending. M144A2 blockers remain: exact hosted history names mapping, automatic exposure, effective credentials, old deployments and bypass, actual IdP signing keys/registration. No manifest/release approval changes, no writer flags, PR #3 unchanged draft. Existing M144B1/B2 disposable passes remain as recorded, not approval for new hosted code.
