-- P26E: protect student master-data rules at database level.
-- Local-first. Verify existing production rows before any production push.

create unique index if not exists students_code_category_ci_unique
  on public.students (lower(btrim(code)), category);

alter table public.students
  drop constraint if exists students_category_allowed;
alter table public.students
  add constraint students_category_allowed
  check (category in ('SD','SMP','SMA','Independent'));

alter table public.students
  drop constraint if exists students_level_matches_category;
alter table public.students
  add constraint students_level_matches_category
  check (category = 'Independent' or level = category);
