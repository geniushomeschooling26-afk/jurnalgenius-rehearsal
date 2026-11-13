# Jurnal Genius — M-004 implementation notes

**Status:** implemented in draft PR #3; tested in temporary PostgreSQL CI only. **Not deployed** to staging/production.
**Date:** 2026-10-22. This document complements the ten project handoff documents; do not treat it as release approval.

## Scope delivered
- `student_academic_profiles`: one confidential academic/guardian record per `students.id`, created only via server-side admin API.
- `student_monthly_attitudes`: one confidential row per student and reporting month, six report-form indicators, individually nullable.
- Admin-only menus: **Master Data > Biodata Akademik & Wali** and **Laporan Akademik > Penilaian Sikap Bulanan**.
- API: `GET/PUT /api/admin/student-profiles/:id` and `GET/PUT /api/admin/student-attitudes?studentId=<uuid>&month=YYYY-MM`.
- RPC write operations with optimistic version validation and student ID FK. Version 0 means new row; writes with stale versions return `VERSION_CONFLICT`.
- New migration: `supabase/migrations/20261022000400_academic_data_and_attitudes.sql`.

## Strict data boundaries
- Teacher-facing `students`, `journals`, journal forms, and IFP records are unchanged. Existing `students.code` is not necessarily NIS.
- Sensitive birth/guardian/profile fields are **not** attached to existing teacher master-data endpoints.
- New tables have RLS and no direct `anon`/`authenticated` permission. Only server service-role calls after `requireAdminSession` may access them.
- Client state is in React only; do not put guardian details into localStorage, URL parameters, analytics, server logs, or browser console.
- Only UUID `students.id` binds profiles/attitudes to students. Existing `students.level` supplies SD/SMP/SMA; `students.is_active` represents active status.
- The monthly attitudes are **draft data**, not a final/signoff report.

## Academic policy still open: do not guess
- **Open ADR:** six report indicators are fixed to the parent blanko: kerajinan, kesopanan, kedisiplinan, tanggung jawab, toleransi, komunikasi.
- The current draft stores A/B/C/D and optional blanks under `scale_version='draft-abcd-v1'`, only as a reversible implementation proposal. Academic owner must ratify meaning, boundaries and grading rules before parent report finalization.
- The historical PSIKO worksheet has a different 7-indicator rubric; do not map those 7 indicators automatically onto these 6.
- School year and semester selection, signature policy, and session counting for attendance still require confirmation for M-005/M-006.
- No automatic grade is inferred from teacher attitude notes or counselor descriptions.
- Unfilled guardian fields/grades must remain empty; report preview must surface missing required information.

## Security/design limitation
- Existing `/admin` login uses a shared admin password with no individual identity or academic-admin-specific role claim. These routes require that admin session but cannot distinguish one admin staff member from another. Before production release, review whether academic-only permission and named audit actor are mandatory.
- An authenticated counselor without the admin cookie cannot call these endpoints.
- Production migrations and credential settings are not changed by this PR.

## Verification
- Isolated PostgreSQL 16 smoke `tests/admin-academic-smoke.sql`: RLS, permission grants, insert/update conflicts, nullable grades, invalid grades/month.
- Node tests `tests/admin-academic-data.test.mjs`: endpoint auth, validation, origin, contract fields, stale writes, unchanged journal/IFP routes.
- CI runs `npm run build` with the main app.
- NOT RUN: Supabase staging, live browser E2E, parent PDF/Excel, deployment migration, real student data reconciliation.

## Next gate
M-005 may read profiles/attitudes for preview **only through an authenticated admin API**; final report must not be approved until academic grading scale and attendance counting semantics are resolved. Confirm policy in the central handoff documentation before using M-004 values as final.
