-- CI-only operator transaction. No runtime function, migration or privilege change.
-- Caller must keep target isolated, run psql --single-transaction ON_ERROR_STOP.
-- Locks also prevent concurrent mutations during the transaction; no traffic is permitted after it.
lock table public.m047_staff_sessions,m140_counselor_private.sessions,m138_auth_private.m045_oidc_attempts in access exclusive mode;
do $hold$
begin
 if current_user<>'postgres' or session_user<>'postgres' or exists(select 1 from pg_roles where rolname=current_user and rolsuper) then raise exception 'M144B3_OPERATOR_CONTEXT';end if;
 if not exists(select 1 from m140_counselor_private.control where singleton and not writes_open)
 or not exists(select 1 from m140_counselor_private.admin_control where singleton and not enabled)
 or not exists(select 1 from m143_sheet_private.control where singleton and not enabled) then raise exception 'M144B3_WRITER_HOLD';end if;
end;$hold$;
-- Retain digests so pre-recovery token replay cannot be reissued. Existing revocation timestamps preserved.
update public.m047_staff_sessions set revoked_at=greatest(clock_timestamp(),created_at) where revoked_at is null;
-- Real fault occurs after staff mutation, before counselor/attempt mutation.
\if :inject_failure
do $fault$ begin raise exception 'M144B3_INJECTED_AFTER_STAFF_REVOKE';end;$fault$;
\endif
update m140_counselor_private.sessions set revoked_at=clock_timestamp() where revoked_at is null;
delete from m138_auth_private.m045_oidc_attempts;
do $verify$
begin
 if exists(select 1 from public.m047_staff_sessions where revoked_at is null)
 or exists(select 1 from m140_counselor_private.sessions where revoked_at is null)
 or exists(select 1 from m138_auth_private.m045_oidc_attempts) then raise exception 'M144B3_INCOMPLETE_BARRIER';end if;
end;$verify$;
