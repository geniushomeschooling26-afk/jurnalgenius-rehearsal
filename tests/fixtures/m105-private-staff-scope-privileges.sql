-- M-105 CI-only privilege boundary AFTER successful M-104 Docker HTTP tests.
-- This fixture must never be installed on school Supabase, staging, or deployed APIs.
-- M-104's postgres-owned SECURITY DEFINER remains a test-only pilot, NOT
-- production least privilege or an identity system.
begin;

-- M-042/M-047/M-049 prototypes intentionally exposed direct DML to
-- service_role for earlier test suites. Those grants can forge staff, issue
-- sessions, or change per-student manage scopes even when journal table DML
-- and legacy RPC EXECUTE are denied. Close that test-only privilege gap last.
revoke all on table m042_audit_prototype.staff_identities from service_role;
revoke all on table public.m047_staff_sessions from service_role;
-- M-047 granted UPDATE(revoked_at) at COLUMN level. Revoking table-wide
-- UPDATE does not revoke an independent column-level privilege.
revoke update(revoked_at) on table public.m047_staff_sessions
  from service_role;
revoke all on table public.m049_staff_student_scopes from service_role;

-- The old session and authorization helpers run with caller privileges.
-- Leaving them callable is unnecessary after the credential boundary closes.
revoke execute on function public.m047_issue_staff_session(text,uuid)
  from service_role;
revoke execute on function public.m047_resolve_staff_session(text)
  from service_role;
revoke execute on function public.m047_revoke_staff_session(text)
  from service_role;
revoke execute on function public.m047_revoke_all_staff_sessions(uuid)
  from service_role;
revoke execute on function public.m049_authorize_scoped_object(text,text,uuid,text)
  from service_role;
revoke execute on function public.m049_get_synthetic_student_note(text,uuid)
  from service_role;
revoke execute on function public.m049_save_synthetic_student_note(text,uuid,text,text)
  from service_role;

-- Keep only the specific journal boundary callable by synthetic service JWT.
-- Its test-only postgres definer reads protected identity/scope rows internally.
-- No new public grant, permissive RLS policy, or route activation is added.
do $m105_check$
declare
  v_table text;
  v_action text;
  v_func text;
begin
  foreach v_table in array array[
    'm042_audit_prototype.staff_identities',
    'public.m047_staff_sessions',
    'public.m049_staff_student_scopes'
  ] loop
    foreach v_action in array array['SELECT','INSERT','UPDATE','DELETE'] loop
      if has_table_privilege('service_role',v_table,v_action) then
        raise exception 'M105_STAFF_BOUNDARY_DML_REMAINS: % %',
          v_table,v_action using errcode='23514';
      end if;
    end loop;
  end loop;
  -- has_table_privilege does not prove a column-level UPDATE grant was
  -- removed. Check effective access to ANY column separately.
  if has_any_column_privilege('service_role',
     'public.m047_staff_sessions','UPDATE') then
    raise exception 'M105_STAFF_SESSION_COLUMN_UPDATE_REMAINS'
      using errcode='23514';
  end if;
  foreach v_func in array array[
    'public.m047_issue_staff_session(text,uuid)',
    'public.m047_resolve_staff_session(text)',
    'public.m047_revoke_staff_session(text)',
    'public.m047_revoke_all_staff_sessions(uuid)',
    'public.m049_authorize_scoped_object(text,text,uuid,text)',
    'public.m049_get_synthetic_student_note(text,uuid)',
    'public.m049_save_synthetic_student_note(text,uuid,text,text)'
  ] loop
    if has_function_privilege('service_role',v_func,'EXECUTE') then
      raise exception 'M105_LEGACY_STAFF_HELPER_EXECUTE_REMAINS: %',v_func
        using errcode='23514';
    end if;
  end loop;
  if not has_function_privilege('service_role',
    'public.m104_guarded_journal_write(text,text,jsonb,integer,text)',
    'EXECUTE') then
    raise exception 'M105_GUARDED_JOURNAL_RPC_REVOKED' using errcode='23514';
  end if;
  if not has_table_privilege('service_role',
    'public.m104_journal_write_audits','SELECT') then
    raise exception 'M105_JOURNAL_AUDIT_READ_REMOVED' using errcode='23514';
  end if;
end;
$m105_check$;
commit;
notify pgrst,'reload schema';
