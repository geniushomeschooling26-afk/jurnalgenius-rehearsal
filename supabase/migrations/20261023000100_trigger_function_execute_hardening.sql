-- M-015: remove public Data API execution of trigger-only SECURITY DEFINER functions.
-- This migration only changes EXECUTE grants. It does NOT disable, replace or
-- delete event/row triggers and does not touch production student data.
-- Safe on local PostgreSQL fixtures where rls_auto_enable() is absent.
begin;

do $$
begin
  if to_regprocedure('public.record_journal_audit()') is not null then
    revoke execute on function public.record_journal_audit()
      from public, anon, authenticated;
    -- The write path uses server-only credentials; retain server permission.
    grant execute on function public.record_journal_audit() to service_role;
  end if;

  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable()
      from public, anon, authenticated;
    -- Called internally by its event trigger, not by the Data API.
  end if;
end $$;
commit;
