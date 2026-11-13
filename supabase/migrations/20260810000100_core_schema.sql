-- Jurnal Genius local/dev baseline: core relational schema only.
-- Intentionally excludes Google Sheet webhook/pg_net/pg_cron side effects.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  level text not null check (level in ('SD','SMP','SMA')),
  category text not null,
  display_all boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code, category)
);

create index if not exists idx_students_code on public.students(code);
create index if not exists idx_students_category on public.students(category);

create table if not exists public.journals (
  id uuid primary key default gen_random_uuid(),
  session_key text not null unique,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  journal_date date not null,
  material text not null,
  sheet_sync_status text not null default 'pending'
    check (sheet_sync_status in ('pending','synced','failed')),
  sheet_synced_at timestamptz,
  sheet_sync_error text,
  sheet_sync_revision integer not null default 0,
  sheet_sync_operation text not null default 'create'
    check (sheet_sync_operation in ('create','update')),
  sheet_sync_original_session_key text,
  sheet_sync_last_attempt_at timestamptz,
  data_origin text not null default 'app'
    check (data_origin in ('app','legacy_sheet')),
  legacy_imported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_journals_teacher_date
  on public.journals(teacher_id, journal_date desc, created_at desc);
create index if not exists idx_journals_subject_date
  on public.journals(subject_id, journal_date desc);
create index if not exists idx_journals_sync_status
  on public.journals(sheet_sync_status, updated_at desc);
create index if not exists idx_journals_data_origin
  on public.journals(data_origin);

create table if not exists public.journal_students (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid not null references public.journals(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  attendance text not null default 'Hadir'
    check (attendance in ('Hadir','Sakit','Izin','Alpa')),
  attendance_note text,
  score numeric(5,2) check (score is null or (score >= 0 and score <= 100)),
  academic_note text,
  attitude_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (journal_id, student_id),
  check (
    attendance <> 'Hadir'
    or (nullif(btrim(academic_note), '') is not null
        and nullif(btrim(attitude_note), '') is not null)
  )
);

create index if not exists idx_journal_students_journal
  on public.journal_students(journal_id);
create index if not exists idx_journal_students_student
  on public.journal_students(student_id);

alter table public.teachers enable row level security;
alter table public.subjects enable row level security;
alter table public.students enable row level security;
alter table public.journals enable row level security;
alter table public.journal_students enable row level security;

revoke all on table public.teachers, public.subjects, public.students,
  public.journals, public.journal_students from anon, authenticated;
grant select, insert, update, delete on table public.teachers, public.subjects,
  public.students, public.journals, public.journal_students to service_role;
