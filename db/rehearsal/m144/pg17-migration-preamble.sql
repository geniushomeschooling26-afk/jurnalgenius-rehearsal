-- M-144B1 candidate only: PostgreSQL 17, same transaction as the 13 M143 packs.
-- Not hosted authorization; never apply separately or persist role defaults.
do $preflight$
begin
 if current_setting('server_version_num')::integer / 10000 <> 17
    or current_user <> 'postgres' or session_user <> 'postgres'
    or not exists(select 1 from pg_roles where rolname=current_user and rolcanlogin
      and rolcreaterole and rolcreatedb and rolbypassrls and not rolsuper)
    or current_setting('createrole_self_grant') <> '' then
  raise exception 'M144B1_MIGRATION_CONTEXT';
 end if;
end;$preflight$;
-- SET: schema authorization and SET LOCAL ROLE.
-- INHERIT: grant/revoke on owner-created functions after RESET ROLE.
-- Only the creating migration administrator gains these memberships.
set local createrole_self_grant = 'set,inherit';
