-- M-093 CI ONLY: hold verified staff/scope locks during archive, then race
-- revocation in a disposable PostgreSQL/PostgREST Docker network.
-- NEVER DEPLOY. SECURITY DEFINER is owned by Docker test postgres superuser.
begin;
select public.m047_issue_staff_session(repeat('c',64),
  '47000000-0000-4000-8000-000000000001'::uuid);
select public.m047_issue_staff_session(repeat('d',64),
  '47000000-0000-4000-8000-000000000001'::uuid);

create function public.m093_hold_then_archive(
  p_session_digest text,p_student_id uuid,p_month date,
  p_snapshot jsonb,p_request_id text,p_hold_seconds integer
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_staff uuid;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null or p_month is null
    or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_hold_seconds is null or p_hold_seconds not between 2 and 6
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  -- Keep session, staff identity and exact manage grant locked until the
  -- nested M-092 archive and actor audit both commit (or roll back).
  select t.staff_id into v_staff
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g on g.staff_id=t.staff_id
    and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_staff is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;
  perform pg_catalog.pg_sleep(p_hold_seconds::double precision);
  return public.m092_archive_with_staff_scope(
    p_session_digest,p_student_id,p_month,p_snapshot,p_request_id);
end;
$fn$;

-- Read-only observability of table-level RowShareLock acquired by FOR SHARE.
-- This is an automatic relation lock, NOT a manual LOCK TABLE on sources.
create function public.m093_scoped_reader_active()
returns boolean language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select exists (
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='public.m047_staff_sessions'::regclass
      and l.mode='RowShareLock' and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  ) and exists (
    select 1 from pg_catalog.pg_locks l
    where l.locktype='relation'
      and l.relation='public.m049_staff_student_scopes'::regclass
      and l.mode='RowShareLock' and l.granted
      and l.pid<>pg_catalog.pg_backend_pid()
  );
$fn$;

revoke all on function public.m093_hold_then_archive(text,uuid,date,jsonb,text,integer)
  from public,anon,authenticated;
revoke all on function public.m093_scoped_reader_active()
  from public,anon,authenticated;
grant execute on function public.m093_hold_then_archive(text,uuid,date,jsonb,text,integer)
  to service_role;
grant execute on function public.m093_scoped_reader_active()
  to service_role;
commit;
notify pgrst, 'reload schema';
