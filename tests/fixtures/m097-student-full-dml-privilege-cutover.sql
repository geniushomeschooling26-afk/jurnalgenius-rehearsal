-- M-097 CI-ONLY: close remaining direct INSERT/DELETE privileges on
-- public.students for service_role in disposable internal Docker only.
-- NEVER APPLY TO SCHOOL SUPABASE / STAGING / PRODUCTION.
-- Must run AFTER M-096: M-080 needs direct PATCH negative control,
-- and M-096 first confirms UPDATE is denied yet scoped rename works.
begin;
revoke insert,delete on table public.students from service_role;
-- Fail fixture installation if any direct student DML privilege remains.
-- RLS and role inheritance are not assumed; has_table_privilege checks
-- effective grants for this synthetic PostgREST role.
do $m097$
begin
  if has_table_privilege('service_role','public.students','INSERT')
    or has_table_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
  then
    raise exception 'M097_DIRECT_STUDENT_DML_STILL_GRANTED'
      using errcode='23514';
  end if;
  if not has_table_privilege('service_role','public.students','SELECT') then
    raise exception 'M097_STUDENT_SELECT_UNEXPECTEDLY_REVOKED'
      using errcode='23514';
  end if;
end;
$m097$;
commit;
notify pgrst,'reload schema';
