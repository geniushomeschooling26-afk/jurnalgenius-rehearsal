-- Disposable PG17 only. Executed by synthetic bootstrap superuser.
create role postgres login nosuperuser createdb createrole bypassrls inherit;
alter database postgres owner to postgres;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant anon,authenticated,service_role to postgres with admin true, inherit true, set true;
-- Observed platform-shaped public defaults. Synthetic supabase_admin is never used for migration.
create role supabase_admin nologin;
alter default privileges for role postgres in schema public grant all on tables to postgres,anon,authenticated,service_role;
alter default privileges for role postgres in schema public grant all on sequences to postgres,anon,authenticated,service_role;
alter default privileges for role postgres in schema public grant execute on functions to postgres,anon,authenticated,service_role;
alter default privileges for role supabase_admin in schema public grant all on tables to postgres,anon,authenticated,service_role;
alter default privileges for role supabase_admin in schema public grant all on sequences to postgres,anon,authenticated,service_role;
alter default privileges for role supabase_admin in schema public grant execute on functions to postgres,anon,authenticated,service_role;
