-- Local/dev operational helpers used by the existing Vercel API.

create table if not exists public.api_rate_limits (
  rate_key text not null,
  window_started_at timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (rate_key, window_started_at)
);

alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from anon, authenticated;
grant select, insert, update, delete on table public.api_rate_limits to service_role;

create or replace function public.consume_api_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_count integer;
  v_reset_at timestamptz;
  v_retry integer;
begin
  if nullif(btrim(p_key), '') is null or length(p_key) > 200 then
    raise exception 'INVALID_RATE_LIMIT_KEY';
  end if;
  if p_limit < 1 or p_limit > 1000 then
    raise exception 'INVALID_RATE_LIMIT_LIMIT';
  end if;
  if p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'INVALID_RATE_LIMIT_WINDOW';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );
  v_reset_at := v_window_start + make_interval(secs => p_window_seconds);

  insert into public.api_rate_limits (rate_key, window_started_at, request_count, updated_at)
  values (p_key, v_window_start, 1, v_now)
  on conflict (rate_key, window_started_at)
  do update set
    request_count = public.api_rate_limits.request_count + 1,
    updated_at = excluded.updated_at
  returning request_count into v_count;

  v_retry := greatest(1, ceil(extract(epoch from (v_reset_at - v_now)))::integer);

  return jsonb_build_object(
    'allowed', v_count <= p_limit,
    'limit', p_limit,
    'remaining', greatest(0, p_limit - v_count),
    'retryAfterSeconds', v_retry,
    'resetAt', to_char(v_reset_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

revoke all on function public.consume_api_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text, integer, integer)
  to service_role;

create table if not exists public.journal_audit_logs (
  id uuid primary key default gen_random_uuid(),
  journal_id uuid references public.journals(id) on delete set null,
  session_key text not null,
  action text not null check (action in ('create','update')),
  revision integer not null default 0,
  teacher_id uuid references public.teachers(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  journal_date date,
  material text,
  data_origin text,
  created_at timestamptz not null default now()
);

alter table public.journal_audit_logs enable row level security;
revoke all on table public.journal_audit_logs from anon, authenticated;
grant select, insert on table public.journal_audit_logs to service_role;

create or replace function public.record_journal_audit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := 'create';
  elsif new.sheet_sync_revision > old.sheet_sync_revision then
    v_action := 'update';
  else
    return new;
  end if;

  insert into public.journal_audit_logs (
    journal_id, session_key, action, revision, teacher_id,
    subject_id, journal_date, material, data_origin
  ) values (
    new.id, new.session_key, v_action, new.sheet_sync_revision,
    new.teacher_id, new.subject_id, new.journal_date, new.material,
    new.data_origin
  );
  return new;
end;
$$;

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
for each row execute function public.capture_sheet_sync_context();

drop trigger if exists journal_audit_insert on public.journals;
create trigger journal_audit_insert
after insert on public.journals
for each row execute function public.record_journal_audit();

drop trigger if exists journal_audit_update on public.journals;
create trigger journal_audit_update
after update of sheet_sync_revision on public.journals
for each row
when (new.sheet_sync_revision > old.sheet_sync_revision)
execute function public.record_journal_audit();
