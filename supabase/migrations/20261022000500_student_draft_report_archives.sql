-- M-006: immutable INTERNAL DRAFT snapshots only. No publication is authorized.
begin;
create table if not exists public.student_report_draft_archives (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  report_month date not null,
  snapshot_hash text not null,
  snapshot_data jsonb not null,
  status text not null default 'draft' check (status='draft'),
  created_at timestamptz not null default now(),
  constraint draft_month_first_day check (report_month=date_trunc('month',report_month)::date),
  constraint draft_sha256 check (snapshot_hash ~ '^[a-f0-9]{64}$'),
  constraint draft_preview_only check (
    snapshot_data->>'reportType'='internal_preview'
    and snapshot_data->>'finalized'='false'
    and snapshot_data->>'issuable'='false'
  ),
  constraint draft_archive_unique unique(student_id,report_month,snapshot_hash)
);
create index if not exists idx_student_report_archives_history
  on public.student_report_draft_archives(student_id,report_month,created_at desc);
alter table public.student_report_draft_archives enable row level security;
revoke all on table public.student_report_draft_archives from public,anon,authenticated;
grant select,insert on table public.student_report_draft_archives to service_role;
-- Intentionally NO update or delete grants, even to service_role.
-- Only migration administrators may modify schema.
commit;
