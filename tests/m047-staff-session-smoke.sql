-- M-047 isolated PostgreSQL smoke. All session modifications ROLLBACK.
begin;

do $check$
begin
  if not (select relrowsecurity from pg_class
      where oid='public.m047_staff_sessions'::regclass)
    or has_table_privilege('anon','public.m047_staff_sessions','SELECT')
    or has_table_privilege('authenticated','public.m047_staff_sessions','INSERT')
    or has_table_privilege('service_role','public.m047_staff_sessions','DELETE')
    or has_column_privilege('service_role','public.m047_staff_sessions','session_digest','UPDATE')
    or not has_column_privilege('service_role','public.m047_staff_sessions','revoked_at','UPDATE')
    or not has_function_privilege('service_role',
      'public.m047_resolve_staff_session(text)','EXECUTE')
    or has_function_privilege('anon','public.m047_issue_staff_session(text,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.m047_resolve_staff_session(text)','EXECUTE')
    or has_function_privilege('anon','public.m047_revoke_staff_session(text)','EXECUTE')
    or has_function_privilege('authenticated',
      'public.m047_revoke_all_staff_sessions(uuid)','EXECUTE')
  then raise exception 'M047_ROLE_GRANT_OR_RLS_FAILURE';end if;
end;
$check$;

set local role service_role;
do $check$
declare v jsonb;
begin
  if not public.m047_issue_staff_session(repeat('a',64),
    '47000000-0000-4000-8000-000000000001') then
    raise exception 'M047_ISSUE_ADMIN_FAILED';end if;
  if public.m047_issue_staff_session(repeat('a',64),
    '47000000-0000-4000-8000-000000000002') then
    raise exception 'M047_COLLISION_OVERWROTE_OWNER';end if;
  v:=public.m047_resolve_staff_session(repeat('a',64));
  if v->>'role'<>'academic_admin'
    or v->>'staffId'<>'47000000-0000-4000-8000-000000000001'
    then raise exception 'M047_WRONG_OWNER_OR_ROLE';end if;
  if public.m047_issue_staff_session(repeat('b',64),
    '47000000-0000-4000-8000-000000000003') then
    raise exception 'M047_DISABLED_USER_GRANTED_SESSION';end if;
  if not public.m047_issue_staff_session(repeat('c',64),
    '47000000-0000-4000-8000-000000000002') then
    raise exception 'M047_AUDITOR_ISSUE_FAILED';end if;
  v:=public.m047_resolve_staff_session(repeat('c',64));
  if v->>'role'<>'academic_auditor' then
    raise exception 'M047_ROLE_SNAPSHOT_MISSING';end if;
  if public.m047_resolve_staff_session(repeat('z',64)) is not null then
    raise exception 'M047_MALFORMED_DIGEST_ACCEPTED';end if;
  if public.m047_resolve_staff_session(repeat('f',64)) is not null then
    raise exception 'M047_UNKNOWN_SESSION_ACCEPTED';end if;
  if not public.m047_revoke_staff_session(repeat('a',64)) then
    raise exception 'M047_REVOKE_FAILED';end if;
  if public.m047_revoke_staff_session(repeat('a',64)) then
    raise exception 'M047_SECOND_REVOKE_SUCCEEDED';end if;
  if public.m047_resolve_staff_session(repeat('a',64)) is not null then
    raise exception 'M047_REVOKED_SESSION_ACTIVE';end if;
  if public.m047_revoke_all_staff_sessions(
    '47000000-0000-4000-8000-000000000002')<>1 then
    raise exception 'M047_REVOKE_ALL_DID_NOT_COUNT';end if;
  if public.m047_resolve_staff_session(repeat('c',64)) is not null then
    raise exception 'M047_REVOKE_ALL_FAILED';end if;
  if not public.m047_issue_staff_session(repeat('d',64),
    '47000000-0000-4000-8000-000000000001') then
    raise exception 'M047_REISSUE_FAILED';end if;
end;
$check$;
reset role;

-- A change to an existing active person's role must invalidate the role
-- snapshot on all old sessions instead of granting upgraded privileges.
update m042_audit_prototype.staff_identities
set role='academic_auditor'
where id='47000000-0000-4000-8000-000000000001';
set local role service_role;
do $check$
begin
  if public.m047_resolve_staff_session(repeat('d',64)) is not null then
    raise exception 'M047_OLD_ROLE_SESSION_REMAINED_ACTIVE';end if;
end;
$check$;
reset role;
update m042_audit_prototype.staff_identities
set role='academic_admin'
where id='47000000-0000-4000-8000-000000000001';
set local role service_role;
do $check$
begin
  if public.m047_resolve_staff_session(repeat('d',64)) is not null then
    raise exception 'M047_ROLE_REVERT_REACTIVATED_OLD_SESSION';end if;
end;
$check$;
reset role;

-- Expiry is enforced using PostgreSQL time, not browser timestamps.
do $check$
declare v_at timestamptz:=clock_timestamp()-interval '2 hours';
begin
  insert into public.m047_staff_sessions
    (session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at)
  values (repeat('e',64),'47000000-0000-4000-8000-000000000001',
    'academic_admin',2,v_at,v_at+interval '1 hour');
end;
$check$;
set local role service_role;
do $check$
begin
  if public.m047_resolve_staff_session(repeat('e',64)) is not null then
    raise exception 'M047_EXPIRED_SESSION_ACTIVE';end if;
end;
$check$;
reset role;

-- Disabling the staff account invalidates issued sessions immediately.
update m042_audit_prototype.staff_identities set active=false
where id='47000000-0000-4000-8000-000000000001';
set local role service_role;
do $check$
begin
  if public.m047_resolve_staff_session(repeat('d',64)) is not null then
    raise exception 'M047_DISABLED_STAFF_STILL_AUTHORIZED';end if;
end;
$check$;
reset role;
update m042_audit_prototype.staff_identities set active=true
where id='47000000-0000-4000-8000-000000000001';
set local role service_role;
do $check$
begin
  if public.m047_resolve_staff_session(repeat('d',64)) is not null then
    raise exception 'M047_REENABLED_STAFF_REACTIVATED_OLD_SESSION';end if;
end;
$check$;
reset role;

rollback;
