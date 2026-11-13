-- M-122: AFTER M-108, M-109, M-111, M-112, M-113, M-121.
-- DISPOSABLE DOCKER-ONLY, NEVER DEPLOY to school or Preview/Production.
-- M-108 deliberately revoked the subject grant; M-111 has already
-- restored it AFTER M-109 completed all negative revocation controls.
-- Assert that exact synthetic grant is present; never insert it again.
begin;
do $m122_pre$
begin
  if to_regprocedure('public.m121_master_bootstrap_for_staff(text)') is null
    or (select pg_get_userbyid(proowner) from pg_proc where
      oid='m108_master_private.m121_master_bootstrap_for_staff(text)'::regprocedure)
      is distinct from 'm108_master_owner'
  then raise exception 'M122_REQUIRES_M121_PRIVATE_BOOTSTRAP' using errcode='23514';end if;
  if to_regprocedure('public.m111_master_contract_proof()') is null
    or to_regprocedure('public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text,integer)') is null
  then raise exception 'M122_REQUIRES_M111_M113_COMPLETION'
    using errcode='23514';end if;
  if not exists(select 1 from public.m107_master_global_grants where
    staff_id='47000000-0000-4000-8000-000000000001'::uuid
    and resource='subject' and grant_kind='manage')
  then raise exception 'M122_REQUIRES_M111_SUBJECT_GRANT_RESTORED'
    using errcode='23514';end if;
  if (select role from m042_audit_prototype.staff_identities
      where id='47000000-0000-4000-8000-000000000001'::uuid)
      is distinct from 'academic_admin'
  then raise exception 'M122_EXPECTED_RESTORED_ADMIN' using errcode='23514';end if;
  -- M-112 intentionally invalidated its n=42..44 sessions during a
  -- real role-downgrade test. M-113 subsequently inserted FRESH n=46/47
  -- with the final auth epoch; both must remain valid here.
  if (select count(*) from public.m047_staff_sessions t
      join m042_audit_prototype.staff_identities s on s.id=t.staff_id
      where t.session_digest in (
        '7d13815f57f907737de9f172898b34a2eecef87b1aa720a150a4f9bf358c2bf4',
        'fb44acbe435e324907a109beb0c5b9b44adf64a058de7200cb3b131b3d2ece9c'
      ) and t.revoked_at is null and t.expires_at>clock_timestamp()
        and s.id='47000000-0000-4000-8000-000000000001'::uuid
        and s.active and s.role='academic_admin'
        and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch
     ) <> 2
  then raise exception 'M122_REQUIRES_M113_FRESH_SESSIONS'
    using errcode='23514';end if;
end;
$m122_pre$;
-- Calls the actual M-121 routine, then deliberately holds all FOR SHARE
-- row locks from the same PostgreSQL transaction. No independent replica.
create function public.m122_test_hold_atomic_bootstrap(
  p_session_digest text,p_hold_ms integer)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $m122_hold$
declare v_result jsonb;
begin
  if p_hold_ms is null or p_hold_ms not between 100 and 1500
  then raise exception 'M122_INVALID_HOLD' using errcode='23514';end if;
  v_result:=public.m121_master_bootstrap_for_staff(p_session_digest);
  if v_result is null then return null;end if;
  perform pg_catalog.pg_sleep(p_hold_ms/1000.0);
  return v_result;
end;
$m122_hold$;

-- Synthetic session only, no caller-supplied identity or arbitrary digest.
-- Matches FRESH M-113 token Buffer.alloc(32,46); M-112's old n=42
-- session was intentionally invalidated by its role downgrade test.
-- SECURITY DEFINER is limited to CI and revoked from anonymous callers.
create function public.m122_test_revoke_fixed_session()
returns boolean language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m122_revoke$
declare v_done boolean;
begin
  update public.m047_staff_sessions set revoked_at=clock_timestamp()
  where session_digest=
    '7d13815f57f907737de9f172898b34a2eecef87b1aa720a150a4f9bf358c2bf4'
    and revoked_at is null returning true into v_done;
  return coalesce(v_done,false);
end;
$m122_revoke$;
revoke all on function public.m122_test_hold_atomic_bootstrap(text,integer)
  from public,anon,authenticated;
revoke all on function public.m122_test_revoke_fixed_session()
  from public,anon,authenticated;
grant execute on function public.m122_test_hold_atomic_bootstrap(text,integer)
  to service_role;
grant execute on function public.m122_test_revoke_fixed_session()
  to service_role;

do $m122_check$
begin
  if has_function_privilege('anon',
       'public.m122_test_hold_atomic_bootstrap(text,integer)','EXECUTE')
    or has_function_privilege('authenticated',
       'public.m122_test_revoke_fixed_session()','EXECUTE')
  then raise exception 'M122_TEST_HELPER_PUBLICLY_EXPOSED'
    using errcode='23514';end if;
  if has_table_privilege('service_role',
       'public.m047_staff_sessions','SELECT')
    or has_any_column_privilege('service_role',
       'public.m082_master_epoch','UPDATE')
  then raise exception 'M122_PRIVATE_BOUNDARY_REGRESSED'
    using errcode='23514';end if;
end;
$m122_check$;
commit;
notify pgrst,'reload schema';
