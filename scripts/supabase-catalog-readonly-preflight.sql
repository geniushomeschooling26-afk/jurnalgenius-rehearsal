-- M-012 | Supabase Jurnal Genius: READ-ONLY catalog preflight.
-- Intended for the Supabase SQL editor or a trusted read-only connection.
-- This file has NO INSERT, UPDATE, DELETE, ALTER, DDL, or student row SELECT.
-- IMPORTANT: Treat qsrkbfxhlhmwsekwcxkx as possibly PRODUCTION until verified.
-- Never put DB credentials or returned private data into a PR or public chat.

-- 1) Project identity and current DB session (safe metadata only).
select current_database() as db_name,
       current_user as db_user,
       current_setting('server_version',true) as postgres_version,
       now() as checked_at;

-- 2) Required table existence, RLS state and direct browser role grants.
with expected(table_name, expected_rls, private_table) as (
  values
    ('teachers',true,false),
    ('students',true,false),
    ('subjects',true,false),
    ('journals',true,false),
    ('journal_students',true,false),
    ('counselor_reports',true,true),
    ('counselor_report_events',true,true),
    ('student_academic_profiles',true,true),
    ('student_monthly_attitudes',true,true),
    ('student_report_draft_archives',true,true)
), actual as (
  select e.*,
         c.oid as table_oid,
         coalesce(c.relrowsecurity,false) as rls_enabled,
         coalesce(has_table_privilege('anon',c.oid,'SELECT'),false) as anon_can_select,
         coalesce(has_table_privilege('authenticated',c.oid,'SELECT'),false) as authenticated_can_select,
         coalesce(has_table_privilege('service_role',c.oid,'SELECT'),false) as service_can_select,
         coalesce(has_table_privilege('service_role',c.oid,'UPDATE'),false) as service_can_update,
         coalesce(has_table_privilege('service_role',c.oid,'DELETE'),false) as service_can_delete
  from expected e
  left join pg_class c on c.oid = to_regclass('public.'||e.table_name)
)
select table_name,
       (table_oid is not null) as exists_in_database,
       rls_enabled,
       anon_can_select,
       authenticated_can_select,
       service_can_select,
       case when private_table then
           table_oid is not null
           and rls_enabled
           and not anon_can_select
           and not authenticated_can_select
           and service_can_select
           and (table_name <> 'student_report_draft_archives'
             or (not service_can_update and not service_can_delete))
         else table_oid is not null end as minimum_check
from actual order by private_table desc,table_name;

-- 3) Required security-definer/invoker RPC names and browser execute permissions.
with expected(signature) as (
  values
    ('public.counselor_write_report(uuid,text,jsonb)'),
    ('public.admin_review_counselor_report(uuid,text,integer,text)'),
    ('public.admin_save_student_academic_profile(uuid,integer,jsonb)'),
    ('public.admin_save_monthly_attitudes(uuid,date,integer,jsonb)')
)
select signature,
       (to_regprocedure(signature) is not null) as exists_in_database,
       coalesce(has_function_privilege('anon',to_regprocedure(signature),'EXECUTE'),false) as anon_can_execute,
       coalesce(has_function_privilege('authenticated',to_regprocedure(signature),'EXECUTE'),false) as authenticated_can_execute,
       coalesce(has_function_privilege('service_role',to_regprocedure(signature),'EXECUTE'),false) as service_can_execute
from expected order by signature;

-- 4) Archive integrity constraints existence (no stored data read).
with expected(name) as (
  values
    ('draft_archive_student_matches_snapshot'),
    ('draft_archive_month_matches_snapshot'),
    ('draft_archive_complete_source_check'),
    ('draft_preview_only'),
    ('draft_archive_unique')
)
select e.name,(c.oid is not null) as exists_in_database
from expected e
left join pg_constraint c on c.conname=e.name
  and c.conrelid=to_regclass('public.student_report_draft_archives')
order by e.name;

-- 5) Applied migration identifiers if Supabase migration history exists.
-- The SQL editor should check this separately if migration history has not
-- been initialized in this project; absence is not proof schema is safe to alter.
select to_regclass('supabase_migrations.schema_migrations') is not null
  as migration_history_table_exists;
