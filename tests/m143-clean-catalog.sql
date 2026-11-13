-- M-143A catalog assertions. Disposable runner only; never installed as schema objects.
begin read only;
do $check$
declare t text;r text;op text;f record;
begin
 foreach t in array array['public.students','public.teachers','public.subjects','public.journals','public.journal_students','public.student_academic_profiles','public.student_monthly_attitudes','public.student_report_draft_archives','public.journal_audit_logs','public.counselor_reports','public.counselor_report_events','public.m059_student_write_gates','public.m082_master_epoch','public.m047_staff_sessions','public.m049_staff_student_scopes','m042_audit_prototype.staff_identities','m042_audit_prototype.academic_action_events','m138_auth_private.m045_oidc_attempts','m140_counselor_private.accounts','m140_counselor_private.sessions','m140_counselor_private.grants','m140_counselor_private.control','m140_counselor_private.admin_control','m140_counselor_private.admin_scopes','public.m140_counselor_write_audits','public.m142_counselor_admin_audits'] loop
  if not exists(select 1 from pg_class where oid=to_regclass(t) and relrowsecurity) then raise exception 'M143_RLS_MISSING %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   foreach op in array array['INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,t,op) then raise exception 'M143_RAW_COLUMN % % %',t,r,op;end if;
   end loop;
   if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE') or has_table_privilege(r,t,'TRIGGER') then raise exception 'M143_RAW_TABLE % %',t,r;end if;
   if (r<>'service_role' or t like 'm%private.%' or t like 'm042_audit_prototype.%' or t in ('public.m047_staff_sessions','public.m049_staff_student_scopes','public.m059_student_write_gates','public.m082_master_epoch')) and has_any_column_privilege(r,t,'SELECT') then raise exception 'M143_RAW_READ % %',t,r;end if;
  end loop;
 end loop;
 for f in select p.oid,p.proname,p.prosecdef,p.proconfig,n.nspname,o.rolname,o.rolcanlogin,o.rolsuper,o.rolbypassrls,o.rolinherit from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner where n.nspname in ('public','m138_auth_private','m140_counselor_private') and p.proname ~ '^m(138|140|141|142)_' loop
  if has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') then raise exception 'M143_BROWSER_RPC %',f.proname;end if;
  if f.nspname='public' and f.prosecdef then raise exception 'M143_PUBLIC_DEFINER %',f.proname;end if;
  if f.prosecdef and (f.rolcanlogin or f.rolsuper or f.rolbypassrls or f.rolinherit or pg_has_role('service_role',f.rolname,'MEMBER') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp')) then raise exception 'M143_OWNER %',f.proname;end if;
 end loop;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','m138_auth_private','m140_counselor_private','m042_audit_prototype') and (p.proname ~ '^m[0-9]+_test_' or p.proname in ('m059_cooperative_write','m082_read_hold','m047_issue_staff_session','m045_create_staff_oidc_attempt','m049_authorize_scoped_object') or coalesce(array_to_string(p.proargnames,','),'') like '%p_hold_%')) then raise exception 'M143_TEST_OR_LEGACY_HELPER';end if;
 if to_regclass('public.m049_synthetic_student_notes') is not null then raise exception 'M143_TEST_TABLE';end if;
 if exists(select 1 from m042_audit_prototype.staff_identities) or exists(select 1 from public.m047_staff_sessions) or exists(select 1 from public.m049_staff_student_scopes) or exists(select 1 from m138_auth_private.m045_oidc_attempts) or exists(select 1 from m140_counselor_private.accounts) or exists(select 1 from m140_counselor_private.sessions) or exists(select 1 from m140_counselor_private.grants) or exists(select 1 from m140_counselor_private.admin_scopes) then raise exception 'M143_UNEXPECTED_ENROLLMENT';end if;
 if (select writes_open from m140_counselor_private.control where singleton) is distinct from false or (select enabled from m140_counselor_private.admin_control where singleton) is distinct from false then raise exception 'M143_BARRIER_OPEN';end if;
 if (select count(*) from public.m082_master_epoch where id=1 and revision=0)<>1 or exists(select id from public.students except select student_id from public.m059_student_write_gates) or (select count(*) from public.students)<>(select count(*) from public.m059_student_write_gates) then raise exception 'M143_GATE_BACKFILL';end if;
 if has_function_privilege('service_role','public.counselor_write_report(uuid,text,jsonb)','EXECUTE') or has_function_privilege('service_role','public.admin_review_counselor_report(uuid,text,integer,text)','EXECUTE') or has_function_privilege('service_role','public.create_journal_from_payload(jsonb)','EXECUTE') or has_function_privilege('service_role','public.update_journal_from_payload(jsonb)','EXECUTE') or has_function_privilege('service_role','public.admin_save_student_academic_profile(uuid,integer,jsonb)','EXECUTE') or has_function_privilege('service_role','public.admin_save_monthly_attitudes(uuid,date,integer,jsonb)','EXECUTE') then raise exception 'M143_LEGACY_RPC';end if;
end;$check$;
rollback;
\echo M-143A catalog PASS: closed controls, clean identities, exact backfill, ACL/RLS and no test helper
