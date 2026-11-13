# M-143E3C3 — Scoped teacher CSV export candidate

Scope: one journal at an explicitly requested revision, CSV only. Existing Preview POST /api/teacher/journal; exact body {action:"export",format:"csv",journalId,expectedRevision}. No caller-supplied identity, notes, month, query string, raw table read or new endpoint. No new pack (eleven immutable packs); use m143_teacher_read detail under existing session, master epoch, ownership, current exact student/subject/month assignments, source/student gate locks, and expiry checks. Denial is 403, stale authorized revision 409, invalid request 422, malformed DTO/unavailable 503, no CSV attachment on error. No new ACL. No direct Google or legacy export path.

Output: UTF-8 BOM, CRLF, 14 fixed columns, quoted data fields, escaped quotes and formula/control prefixes neutralized for untrusted strings. Filename JurnalGenius-Jurnal-<UUID>-r<revision>.csv, no student name in filename. 6 MiB bound, attachment, no-store private, nosniff. Data are current authorized snapshot; not an official parent report, not persistent archive. Client verifies response status, MIME, exact attachment filename, bounded blob and header before download, fresh CSRF, no storage or retry. User must handle student data securely after download.

Acceptance: offline serializer, strict DTO/CSRF/provenance/format, client negative cases; actual PostgREST create/replace export with exact DTO, stale 409, logout denial; actual browser downloadable bytes and teacher-admin assignment revocation denial. Existing clean SQL/catalog/runtime and all other regressions retained. No new production flags. Monthly/bulk CSV and legacy HTML parity excluded; full operational replacement not asserted. E3C4 residual security and M144 hosted acceptance remain blocked. Prior E3C2 400/400 and 4/4 SUCCESS on 888c104 (run 43362975295).


## M-143E3C3 FINAL PASS — single-journal scoped CSV

Exact `1b060b94e5bf69a887a0d2f1bba2da962c3b7004` [Actions #43363525487](https://github.com/geniushomeschooling26-afk/jurnalgenius/actions/runs/43363525487): all four jobs SUCCESS, 404/404 offline, 133 modules, eleven packs, fresh/populated/late rollback, actual PostgREST export/revision fence/logout, actual browser CSV and assignment revoke denial, prior runtime/concurrency/regressions PASS. No bulk monthly/HTML parity; no hosted activation.
