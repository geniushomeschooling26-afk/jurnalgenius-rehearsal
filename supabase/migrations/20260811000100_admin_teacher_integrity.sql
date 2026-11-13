-- P26D: protect teacher master-data uniqueness case-insensitively.
-- Local-first. Verify this migration against production data before any production push.

create unique index if not exists teachers_code_ci_unique
  on public.teachers (lower(btrim(code)));

create unique index if not exists teachers_name_ci_unique
  on public.teachers (lower(btrim(name)));
