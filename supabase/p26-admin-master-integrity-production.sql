-- Jurnal Genius — P26 Admin Master Data Integrity (PRODUCTION)
-- Additive only. Run in Supabase SQL Editor BEFORE deploying P26 Admin CRUD.
-- This script aborts before any schema change if existing production data violates
-- the new case-insensitive uniqueness/category rules.

begin;

do $$
begin
  if exists (
    select 1
    from public.teachers
    group by lower(btrim(code))
    having count(*) > 1
  ) then
    raise exception 'P26_TEACHERS_DUPLICATE_CODE_CI';
  end if;

  if exists (
    select 1
    from public.teachers
    group by lower(btrim(name))
    having count(*) > 1
  ) then
    raise exception 'P26_TEACHERS_DUPLICATE_NAME_CI';
  end if;

  if exists (
    select 1
    from public.subjects
    group by lower(btrim(code))
    having count(*) > 1
  ) then
    raise exception 'P26_SUBJECTS_DUPLICATE_CODE_CI';
  end if;

  if exists (
    select 1
    from public.subjects
    group by lower(btrim(name))
    having count(*) > 1
  ) then
    raise exception 'P26_SUBJECTS_DUPLICATE_NAME_CI';
  end if;

  if exists (
    select 1
    from public.students
    group by lower(btrim(code)), category
    having count(*) > 1
  ) then
    raise exception 'P26_STUDENTS_DUPLICATE_CODE_CATEGORY_CI';
  end if;

  if exists (
    select 1
    from public.students
    where category not in ('SD', 'SMP', 'SMA', 'Independent')
  ) then
    raise exception 'P26_STUDENTS_INVALID_CATEGORY';
  end if;

  if exists (
    select 1
    from public.students
    where category <> 'Independent' and level <> category
  ) then
    raise exception 'P26_STUDENTS_LEVEL_CATEGORY_MISMATCH';
  end if;
end
$$;

create unique index if not exists teachers_code_ci_unique
  on public.teachers (lower(btrim(code)));

create unique index if not exists teachers_name_ci_unique
  on public.teachers (lower(btrim(name)));

create unique index if not exists students_code_category_ci_unique
  on public.students (lower(btrim(code)), category);

alter table public.students
  drop constraint if exists students_category_allowed;
alter table public.students
  add constraint students_category_allowed
  check (category in ('SD', 'SMP', 'SMA', 'Independent'));

alter table public.students
  drop constraint if exists students_level_matches_category;
alter table public.students
  add constraint students_level_matches_category
  check (category = 'Independent' or level = category);

create unique index if not exists subjects_code_ci_unique
  on public.subjects (lower(btrim(code)));

create unique index if not exists subjects_name_ci_unique
  on public.subjects (lower(btrim(name)));

commit;

-- Verification: 6 indexes/constraints expected.
select indexname
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'teachers_code_ci_unique',
    'teachers_name_ci_unique',
    'students_code_category_ci_unique',
    'subjects_code_ci_unique',
    'subjects_name_ci_unique'
  )
order by indexname;

select conname
from pg_constraint
where conrelid = 'public.students'::regclass
  and conname in ('students_category_allowed', 'students_level_matches_category')
order by conname;
