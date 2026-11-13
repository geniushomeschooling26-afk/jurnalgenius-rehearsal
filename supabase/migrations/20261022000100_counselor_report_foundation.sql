-- Counselor reports are private student records. This migration does NOT modify journals or IFP.
-- Run in a controlled database migration after a backup and schema review.
begin;

create table if not exists public.counselor_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  counselor_teacher_id uuid not null references public.teachers(id) on delete restrict,
  report_month date not null,
  behavior_description text not null default '',
  follow_up_plan text not null default '',
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'revision_requested', 'verified')),
  revision_note text not null default '',
  verified_at timestamptz,
  verified_by text,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint counselor_report_month_start check (
    report_month = date_trunc('month', report_month)::date
  ),
  constraint counselor_report_description_limit
    check (char_length(behavior_description) <= 4000),
  constraint counselor_report_follow_up_limit
    check (char_length(follow_up_plan) <= 4000),
  constraint counselor_report_revision_note_limit
    check (char_length(revision_note) <= 2000),
  constraint counselor_report_complete_when_submitted check (
    status not in ('submitted', 'verified') or (
      length(btrim(behavior_description)) > 0
      and length(btrim(follow_up_plan)) > 0
    )
  ),
  constraint counselor_report_verified_consistency check (
    (status = 'verified') = (verified_at is not null)
  ),
  constraint counselor_report_student_month_unique unique (student_id, report_month)
);

create index if not exists idx_counselor_reports_teacher_month
  on public.counselor_reports(counselor_teacher_id, report_month desc);
create index if not exists idx_counselor_reports_status_month
  on public.counselor_reports(status, report_month desc);

create table if not exists public.counselor_report_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.counselor_reports(id) on delete restrict,
  actor_role text not null check (actor_role in ('counselor', 'academic_admin')),
  actor_teacher_id uuid references public.teachers(id) on delete set null,
  action text not null check (action in (
    'created', 'edited', 'submitted', 'revision_requested', 'verified'
  )),
  report_version integer not null check (report_version > 0),
  occurred_at timestamptz not null default now()
);

create index if not exists idx_counselor_report_events_report
  on public.counselor_report_events(report_id, occurred_at desc);

alter table public.counselor_reports enable row level security;
alter table public.counselor_report_events enable row level security;

revoke all on table public.counselor_reports, public.counselor_report_events
  from public, anon, authenticated;
grant select, insert, update on table public.counselor_reports to service_role;
grant select, insert on table public.counselor_report_events to service_role;

-- Only protected server API handlers holding the service-role key can read these tables.
-- Counselor and academic-admin privileges will be enforced separately by the API.
commit;
