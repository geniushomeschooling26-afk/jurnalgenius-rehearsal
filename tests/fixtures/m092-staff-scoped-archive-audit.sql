-- M-092 CI-ONLY: staff session + exact student scope + archive + actor audit.
-- Disposable Docker PostgreSQL only, NEVER a school Supabase migration.
-- Deliberately uses the existing M-089 test postgres SECURITY DEFINER.
-- Neither a browser-provided session digest nor a superuser definer is
-- authorized as a real-world production identity model.
begin;

-- Existing M-047 fixture provides these synthetic, non-real staff identities.
-- Store only disposable digests, never raw cookies.
select public.m047_issue_staff_session(repeat('a',64),
  '47000000-0000-4000-8000-000000000001'::uuid);
select public.m047_issue_staff_session(repeat('b',64),
  '47000000-0000-4000-8000-000000000002'::uuid);
-- M-049 already inserted admin-A manage for student A, and auditor
-- read for student B. Preserve both original grants. Add ONLY auditor-A
-- read to distinguish role denial from lack of student scope.
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind)
values
 ('47000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000071','read');

create function public.m092_archive_with_staff_scope(
  p_session_digest text,p_student_id uuid,p_month date,
  p_snapshot jsonb,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_actor uuid;
  v_archive jsonb;
  v_archive_id uuid;
  v_outcome text;
  v_audit_outcome text;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null or p_month is null
    or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  -- Single function call = one PostgreSQL transaction.
  -- Hold all three auth rows through archive insert and audit append.
  -- Revoke/role/scope updates on these rows wait for commit/rollback.
  select t.staff_id into v_actor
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
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;

  -- M-089 still delegates to M-088/M-086/M-058 global table locks;
  -- M-092 therefore is NOT production-safe source coordination.
  v_archive:=public.m089_guarded_archive_boundary(
    p_student_id,p_month,p_snapshot);
  if v_archive->>'success' is distinct from 'true' then
    return v_archive;
  end if;
  v_outcome:=v_archive->>'status';
  if v_outcome not in ('created','reused') then
    raise exception 'M092_INVALID_ARCHIVE_OUTCOME' using errcode='23514';
  end if;
  v_archive_id:=(v_archive->>'id')::uuid;
  -- M-058 returns created/reused, whereas M-042 audit permits
  -- success/reused. Preserve archive status; normalize only the audit row.
  v_audit_outcome:=case when v_outcome='created' then 'success' else 'reused' end;

  -- The audit event and archive share this ONE transaction. An audit
  -- UNIQUE(request_id,action) collision MUST roll back any archive insert.
  insert into m042_audit_prototype.academic_action_events
    (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
  values
    (v_actor,p_request_id,substring(p_session_digest,1,24),
     'draft_snapshot_create',v_audit_outcome,'draft_archive',v_archive_id);
  return v_archive;
end;
$fn$;

-- Test-only read adapter for asserting the audit event; private schema
-- remains outside PostgREST's public schema.
create function public.m092_test_audit_count(p_request_id text)
returns integer language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select count(*)::integer
  from m042_audit_prototype.academic_action_events e
  where e.request_id=p_request_id
    and e.action='draft_snapshot_create';
$fn$;

revoke all on function public.m092_archive_with_staff_scope(text,uuid,date,jsonb,text)
  from public,anon,authenticated;
revoke all on function public.m092_test_audit_count(text)
  from public,anon,authenticated;
grant execute on function public.m092_archive_with_staff_scope(text,uuid,date,jsonb,text)
  to service_role;
grant execute on function public.m092_test_audit_count(text)
  to service_role;
commit;
notify pgrst, 'reload schema';
