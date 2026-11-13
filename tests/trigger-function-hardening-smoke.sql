-- M-015: read-only assertions over an isolated migrated database.
-- Does not manipulate data. Valid on CI PostgreSQL and Supabase staging.
do $$
declare p oid;
begin
  p := to_regprocedure('public.record_journal_audit()');
  if p is null then raise exception 'JOURNAL_AUDIT_FUNCTION_MISSING'; end if;
  if has_function_privilege('anon',p,'EXECUTE')
    or has_function_privilege('authenticated',p,'EXECUTE') then
    raise exception 'JOURNAL_AUDIT_BROWSER_EXECUTE_REMAINS';
  end if;
  if not has_function_privilege('service_role',p,'EXECUTE') then
    raise exception 'JOURNAL_AUDIT_SERVICE_EXECUTE_MISSING';
  end if;
  if (select count(*) from pg_trigger
      where tgfoid=p and tgrelid='public.journals'::regclass
        and tgname in ('journal_audit_insert','journal_audit_update')
        and tgenabled in ('O','A')) <> 2 then
    raise exception 'JOURNAL_AUDIT_TRIGGERS_NOT_ENABLED';
  end if;

  p := to_regprocedure('public.rls_auto_enable()');
  if p is not null then
    if has_function_privilege('anon',p,'EXECUTE')
       or has_function_privilege('authenticated',p,'EXECUTE') then
      raise exception 'RLS_EVENT_TRIGGER_BROWSER_EXECUTE_REMAINS';
    end if;
    if not exists (select 1 from pg_event_trigger
       where evtfoid=p and evtenabled in ('O','A')) then
      raise exception 'RLS_EVENT_TRIGGER_NOT_ENABLED';
    end if;
  end if;
end $$;
