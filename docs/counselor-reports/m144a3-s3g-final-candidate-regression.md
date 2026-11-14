# M-144A3-S3G — Final candidate regression & evidence closure

Status: FINAL REGRESSION PENDING. Rehearsal only; productionReady=false; activateWriters=false.

## Prior verified evidence
- Baseline source: a7e97f0461e0b405911ae01a9fb9383de7a6a407.
- Real disposable Supabase Auth + Chromium: run 43421152696, job 131871190121, success.
- Actual PostgreSQL, GoTrue and PostgREST registry digests and image IDs passed.
- Isolated Playwright 1.65.0 committed lock, clean working tree and application M-139 lock gate passed.
- Actual UI build, first login/logout, repeat login with a new session/replay protection/logout passed.
- Foreign authorization ID before password, forged state before token exchange, unknown staff, explicit denial and missing ticket without outbound network passed.
- Actual provider wrong PKCE, wrong nonce, inactive staff, auditor and unknown staff rejected.
- Legacy flag-off repeat consent remains fail-closed.
- M-138 real database callback and RS256/nonce/PKCE/session replay/revocation passed.

## Final candidate
This commit changes only workflow trigger coverage and this evidence document. The application, auth implementation, migrations, dependency locks, image digests and release/writer gates are unchanged from the baseline.
Require successful S2A SDK candidate, S3F real Auth + Chromium, and M-131/M-141 full regression on the identical final candidate SHA. Record run IDs and runtime evidence before declaring FINAL PASS.

No original repository, hosted credentials, deployment, production changes or writer activation. No school data; disposable CI only.
