-- Jurnal Genius — P25H-B Automatic Sheet Retry
-- Jalankan SETELAH backend P25H sudah live di Vercel.
-- Memanggil satu retry candidate tiap 2 menit melalui pg_net asynchronous.

create extension if not exists pg_cron;

create or replace function public.request_sheet_sync_retry()
returns void
language plpgsql
security definer
set search_path = public, extensions, vault, net
as $$
declare
  webhook_secret text;
begin
  select decrypted_secret
  into webhook_secret
  from vault.decrypted_secrets
  where name = 'jurnal_sync_secret'
  limit 1;

  if webhook_secret is null then
    raise warning 'jurnal_sync_secret tidak ditemukan';
    return;
  end if;

  perform net.http_post(
    url := 'https://jurnalgenius.vercel.app/api/retry-sheet-sync',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-jurnal-sync-secret', webhook_secret
    ),
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function public.request_sheet_sync_retry() from public;
revoke all on function public.request_sheet_sync_retry() from anon;
revoke all on function public.request_sheet_sync_retry() from authenticated;

select cron.unschedule(jobid)
from cron.job
where jobname = 'jurnal-sheet-sync-retry';

select cron.schedule(
  'jurnal-sheet-sync-retry',
  '*/2 * * * *',
  'select public.request_sheet_sync_retry();'
);

select jobid, jobname, schedule, active
from cron.job
where jobname = 'jurnal-sheet-sync-retry';
