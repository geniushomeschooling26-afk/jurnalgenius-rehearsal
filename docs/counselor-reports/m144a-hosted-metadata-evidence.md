# M-144A — Hosted metadata acceptance evidence (partial / BLOCKED)

Date: 2026-11-13. Target only: JurnalGenius-Staging `jbalmcdlclnipljkurpe`; production `qsrkbfxhlhmwsekwcxkx` excluded. Source candidate `cb325b25b7582fa4e1073ee3e3456fdd3ad314c7` (Actions 43373529839, 427/427, 4/4); SQL candidate `2b0f39dee6a8dbcdc6888b2077161fafcdae10bf`, 13 packs. Evidence-only record, not approval for hosted migration.

## Scope and access

Owner supplied explicit metadata-only authorization and attested owner, security reviewer and staging operator approval in conversation, with a 24-hour window since that confirmation; owner subsequently attested that staging is synthetic-only, no real student/teacher data or copy of production, not a production replica. This is owner-provided attestation, not independent identity verification or a signed release approval. Exact original approval time not persisted here; renew before later hosted inspection if window cannot be established. Reviewer/operator same as attested by owner; no claim of independent review. No credentials or personal records retained. Both original connections returned permission denied; newly connected account jurnalgenius succeeded. Initial COMING_UP and database inaccessible; 2026-11-13 healthy control plane and read-only PostgreSQL metadata at 06:36:59 UTC, security advisor at 06:37:05 UTC, additional isolation catalog at 06:57:27 UTC. All successful catalog reads used BEGIN READ ONLY and ROLLBACK; no row-level student data, writes, DDL, migration, deployment, writer activation or production access.

## Actual hosted metadata

- Project ref/name exact match, region ap-southeast-2, ACTIVE_HEALTHY, PostgreSQL 17.11 (control plane 17.11.0.003). Separate ref from excluded production; owner synthetic-only/non-replica attestation. pg_is_in_recovery false, logical subscriptions 0 (enabled 0), foreign servers/tables 0, one publication; no external integration isolation proof.
- 14 named migration records; SHA-256 of UTF-8 stored SQL (one statement each, array joined with newline) exactly matched GitHub source file bytes 14/14. This proves recorded SQL identity, not full current schema semantic equivalence.
- 12 public tables, all RLS enabled, none forced. Browser anon/authenticated have no effective raw SELECT/INSERT/UPDATE/DELETE/TRUNCATE (including column grants checked). service_role has effective SELECT/INSERT/UPDATE/DELETE across all 12, BYPASSRLS true. 82 constraints validated; zero public views; archive constraints present; three journal triggers and seven event triggers. Ten public functions inspected, capture_sheet_sync_context returns trigger and retains browser EXECUTE; record_journal_audit/rls_auto_enable browser EXECUTE denied. No reviewed candidate role/schema or m143 public RPC installed. Do not interpret baseline as secure final candidate.
- Six public default ACL entries: postgres/supabase_admin for tables/functions/sequences, broad browser/service grants. Review role-specific and global function PUBLIC defaults, explicit final revokes, platform event triggers; no change to Supabase-managed roles without separate review.
- Security advisor returned 12 INFO RLS enabled no policy, 0 WARN/ERROR; baseline server-only architecture. Not a release gate by itself. https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- Data API exposed schemas: session setting null, authenticator role/schema overrides empty. These do not prove control-plane configuration. Operator must provide actual settings evidence (public allowlist, no exposed candidate private schemas).
- PostgreSQL migration-session role postgres: CREATEROLE true, CREATEDB true, SUPERUSER false, BYPASSRLS true. Additional read-only query confirmed createrole_self_grant empty and no existing m143 roles.

## P0 portability finding: PostgreSQL 17 restricted ownership

Pack 001 creates m138_auth_owner then SET LOCAL ROLE m138_auth_owner; subsequent packs similarly create restricted owners and switch roles. No explicit creator SET membership in reviewed pack 001. PostgreSQL 17 non-superuser CREATEROLE default automatic membership grants ADMIN but not SET/INHERIT. The actual hosted role is non-superuser with empty createrole_self_grant; this makes unmodified role switch a concrete expected compatibility failure absent a separately established grant or session setting. No hosted CREATE ROLE or SET ROLE attempted. See https://www.postgresql.org/docs/17/role-attributes.html and https://www.postgresql.org/docs/17/role-membership.html.

Before any M144B application, reproduce on disposable PostgreSQL 17 with a Supabase-shaped non-superuser migration role, default ACL/event-trigger assumptions. Prove exact failure first; design narrowly scoped migration-session membership/bootstrap, explicit SET ability only for migration administrator (no application role inheritance or SET), review unavoidable creator ADMIN membership and final catalog assumptions, test all 13 packs fresh/populated/late rollback, negative privilege drift, PostgREST and browser regressions. Any SQL candidate changes require new hashes, CI and review. No broad grants, superuser workaround, or hosted trial DDL under current read-only authorization. Existing M143 final pass remains valid for original disposable environment, not PG17 hosted portability.

## Exact migration history checksums

| Repository file | Actual server version | SHA-256 (exact match) |
| --- | --- | --- |
| 20260810000100_core_schema.sql | 20261023020842 | `8140feb8b9a653ae05cd0be5118f20483fb08ce0c42421963f2d9873d7db24cc` |
| 20260810000200_create_journal_rpc.sql | 20261023020911 | `21660c608276fa0c4622b86efbf54a9478a0851c2c993722841ccb2f270f4578` |
| 20260810000300_update_journal_rpc.sql | 20261023020916 | `a9d538b880c5bd1efe58a84319a9bedb9fc98ac232e7a41e333d7aba8998ce8d` |
| 20260810000400_local_hardening.sql | 20261023020922 | `c543d14d46013b3f119ccb70cc6f45fb50c3be0d63f02190def52f9f7b482bdb` |
| 20260811000100_admin_teacher_integrity.sql | 20261023020928 | `f38051610e9283dc4d675899cbfaa9f1388e296d0ebe13292280d086eb3dcc09` |
| 20260811000200_admin_student_integrity.sql | 20261023020934 | `56bc150762c8b48d043e2cfa49659b0ab697d551d93aa2ae7c908c9be7117797` |
| 20260811000300_admin_subject_integrity.sql | 20261023020940 | `08cb35af561eb10bc1584481dd9c9180201613bf20b9546229e7fdfab28e9803` |
| 20261022000100_counselor_report_foundation.sql | 20261023020947 | `404ade35934430f0a6aa524959fa4dc5594821a5386a3c0ca59efb7cae9835a6` |
| 20261022000200_counselor_write_rpc.sql | 20261023020953 | `f07856930f80c43caa097fecead57310a62d8cc5d38a60e4ca1d7d3c61dcb456` |
| 20261022000300_admin_counselor_review.sql | 20261023020959 | `d5ff99663ca8618984fdd1009906cdfa328766d2f1bc71467b8b1ec66c8c9eb5` |
| 20261022000400_academic_data_and_attitudes.sql | 20261023021005 | `f8c3b6f3437b799c42e847e6aec491bd22b9f361bd00bb5a605756243a93c754` |
| 20261022000500_student_draft_report_archives.sql | 20261023021023 | `1240ef88b44e1aca369acd3bbcfd5fdbc4720517ae8a31e2c90c0464252e6a17` |
| 20261022000600_draft_archive_integrity.sql | 20261023021029 | `941bc43b5fd3744bab775be12d0fcf6cbad738b9680e05a4780e1f26808e8b72` |
| 20261023000100_trigger_function_execute_hardening.sql | 20261023021841 | `49646bd47c55eff6e496a97fd162a25361d5a03cfdbeb2d2d447c5e7e7b7a5db` |

## Acceptance status (evidence review, not release gates)

| M144A check | Status |
| --- | --- |
| Target identity/organization | observed complete |
| Staging not production/replica | owner attested + DB isolation metadata; external dependency isolation pending |
| Synthetic-only | owner attested |
| History/schema checksum | history 14/14 exact; semantic live schema comparison incomplete |
| Role ACL/default privileges/exposed schemas | catalog observed; Data API settings and PG17 portability unresolved |
| Preview ingress/old deployment isolation | pending, no Vercel live access |
| Server-only secrets/OIDC registration | pending; verify names/scope/binding only, no values |
| Approved scope/window | user attestation received; formal evidence and independent review/renewal pending |

Vercel plugin not connected; need separately approved metadata-only access to exact Preview project/deployment (never production). Owner can instead supply redacted configuration evidence, exact origin, branch binding, old deployment access controls, no production URL, server-only secret presence and OIDC registration/redirect scope. No enabling flags or deploying to prove preflight. Google dependency isolation remains later acceptance. Supabase Data API settings evidence required. Do not change frozen preflight manifest to imply release authorization. All flags false, 15 hosted gates still false, M095 0/10, M090 0/14, PR #3 draft. M144A HOSTED_PREFLIGHT_PARTIAL; M144B BLOCKED_PENDING_PORTABILITY_AND_APPROVAL. Documentation only; no runtime, pack or workflow changes.
