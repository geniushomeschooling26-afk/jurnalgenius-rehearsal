-- M-009 staging readiness: defend archived report data against mismatched metadata.
-- Additive only. Existing archive rows are validated; a mismatch aborts the migration.
begin;
alter table public.student_report_draft_archives
  add constraint draft_archive_student_matches_snapshot
  check (
    snapshot_data ? 'student'
    and snapshot_data->'student'->>'id' = student_id::text
  );
alter table public.student_report_draft_archives
  add constraint draft_archive_month_matches_snapshot
  check (
    snapshot_data ? 'month'
    and snapshot_data->>'month' = to_char(report_month, 'YYYY-MM')
  );
alter table public.student_report_draft_archives
  add constraint draft_archive_complete_source_check
  check (
    snapshot_data ? 'activityTruncated'
    and snapshot_data->>'activityTruncated' = 'false'
    and snapshot_data ? 'activities'
    and jsonb_typeof(snapshot_data->'activities')='array'
    and snapshot_data ? 'journalEntryCounts'
    and jsonb_typeof(snapshot_data->'journalEntryCounts')='object'
  );
commit;
