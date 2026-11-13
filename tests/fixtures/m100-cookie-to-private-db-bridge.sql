-- M-100 Docker-only E2E glue between dormant M-098 server guard
-- and private M-099 owner-backed PostgREST transaction.
-- NEVER INSTALL in school/staging/Production Supabase.
-- Must run AFTER M-099 tests (they revoke their test admin session).
begin;

-- The two fixed opaque tokens are ONLY for isolated Docker regression.
-- Their digests are derived by the same domain-prefixed SHA-256 as
-- staffIndividualSession.js: never install these synthetic credentials.
insert into m099_archive_pilot.staff_sessions
  (session_digest,actor_id,staff_role,auth_epoch,active)
values
  (encode(extensions.digest(convert_to(
    'jurnalgenius:staff-session:v1:ISEhISEhISEhISEhISEhISEhISEhISEhISEhISEhISE','UTF8'
  ),'sha256'),'hex'),
   '47000000-0000-4000-8000-000000000001','academic_admin',1,true),
  (encode(extensions.digest(convert_to(
    'jurnalgenius:staff-session:v1:IiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiI','UTF8'
  ),'sha256'),'hex'),
   '47000000-0000-4000-8000-000000000001','academic_admin',1,true);

-- This is a synthetic DB-backed resolver used as the M-098 store:
-- it is only a preflight. M-099 archive MUST still recheck in transaction.
set local role m099_pilot_owner;
create function m099_archive_pilot.m100_resolve_session(
  p_session_digest text
) returns jsonb language sql security definer
set search_path=pg_catalog,pg_temp as $fn$
  select jsonb_build_object('staffId',s.actor_id,'role',s.staff_role)
  from m099_archive_pilot.staff_sessions s
  where s.session_digest=p_session_digest
    and s.active and s.staff_role='academic_admin';
$fn$;
reset role;

create function public.m100_pilot_resolve_session(p_session_digest text)
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $fn$
  select m099_archive_pilot.m100_resolve_session(p_session_digest);
$fn$;
revoke all on function m099_archive_pilot.m100_resolve_session(text)
  from public,anon,authenticated;
revoke all on function public.m100_pilot_resolve_session(text)
  from public,anon,authenticated;
grant execute on function m099_archive_pilot.m100_resolve_session(text)
  to service_role;
grant execute on function public.m100_pilot_resolve_session(text)
  to service_role;

-- Ensure the resolver, too, is truly owned by the restricted role.
do $m100$
begin
  if (select pg_get_userbyid(p.proowner)
      from pg_proc p
      where p.oid='m099_archive_pilot.m100_resolve_session(text)'::regprocedure
    ) is distinct from 'm099_pilot_owner'
  then
    raise exception 'M100_RESOLVER_OWNER_NOT_RESTRICTED'
      using errcode='23514';
  end if;
end;
$m100$;

commit;
notify pgrst,'reload schema';
