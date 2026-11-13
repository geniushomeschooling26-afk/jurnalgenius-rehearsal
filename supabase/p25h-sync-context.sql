-- Jurnal Genius — P25H-A Sync Context
-- Jalankan SEBELUM deploy backend P25H.
-- Additive: menyimpan konteks yang dibutuhkan bila mirror Google Sheet perlu retry.

begin;

alter table public.journals
  add column if not exists sheet_sync_operation text not null default 'create',
  add column if not exists sheet_sync_original_session_key text,
  add column if not exists sheet_sync_last_attempt_at timestamptz;

alter table public.journals
  drop constraint if exists journals_sheet_sync_operation_check;

alter table public.journals
  add constraint journals_sheet_sync_operation_check
  check (sheet_sync_operation in ('create', 'update'));

create or replace function public.capture_sheet_sync_context()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.sheet_sync_revision is distinct from old.sheet_sync_revision then
    new.sheet_sync_operation := 'update';
    new.sheet_sync_original_session_key := old.session_key;
  end if;
  return new;
end;
$$;

drop trigger if exists journal_capture_sheet_sync_context on public.journals;
create trigger journal_capture_sheet_sync_context
before update of sheet_sync_revision on public.journals
for each row
execute function public.capture_sheet_sync_context();

update public.journals
set sheet_sync_operation = case when sheet_sync_revision > 0 then 'update' else 'create' end,
    sheet_sync_original_session_key = case
      when sheet_sync_revision > 0 and sheet_sync_original_session_key is null then session_key
      else sheet_sync_original_session_key
    end;

commit;

select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'journals'
  and column_name in ('sheet_sync_operation','sheet_sync_original_session_key','sheet_sync_last_attempt_at')
order by column_name;
