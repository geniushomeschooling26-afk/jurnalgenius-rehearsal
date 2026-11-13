-- P26F: protect subject master-data identity rules at database level.
-- Local-first. Verify existing production rows before any production push.

create unique index if not exists subjects_code_ci_unique
  on public.subjects (lower(btrim(code)));

create unique index if not exists subjects_name_ci_unique
  on public.subjects (lower(btrim(name)));
