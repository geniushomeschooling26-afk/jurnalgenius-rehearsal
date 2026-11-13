-- M-137 DISPOSABLE M-077 CATALOG ONLY. NEVER run against school Supabase.
-- No application data rows, DDL, DML or new grants. Assert known boundaries
-- AND known blockers; passing this review cannot grant deployment approval.
begin read only;
do $review$
declare sig text; fn oid; owner_name text; expected record; r text; t text; act text; role_oid oid;
begin
  if current_setting('transaction_read_only')<>'on' then raise exception 'M137_NOT_READ_ONLY';end if;
  for expected in select * from (values
    ('public.m045_create_staff_oidc_attempt(jsonb)',false,true,null::text),
    ('public.m045_consume_staff_oidc_attempt(text,text)',false,true,null),
    ('public.m047_issue_staff_session(text,uuid)',false,false,null),
    ('public.m047_resolve_staff_session(text)',false,false,null),
    ('public.m047_revoke_staff_session(text)',false,false,null),
    ('public.m047_revoke_all_staff_sessions(uuid)',false,false,null),
    ('public.m112_resolve_staff_session(text)',false,true,null),
    ('public.m121_master_bootstrap_for_staff(text)',false,true,null),
    ('public.m116_master_list_for_staff(text,text)',false,true,null),
    ('public.m113_master_write_with_row(text,text,text,uuid,text,text,boolean,bigint,text,integer)',false,true,null),
    ('public.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)',false,true,null),
    ('public.m125_student_create_with_row(text,text,text,text,text,boolean,text,integer)',false,true,null),
    ('public.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)',false,true,null),
    ('public.m128_scoped_student_read(text,uuid,integer)',false,true,null),
    ('public.m129_scoped_student_list(text,uuid,integer,integer)',false,true,null),
    ('public.m134_student_bootstrap_for_staff(text)',false,true,null),
    ('m108_master_private.m112_resolve_staff_session(text)',true,true,'m108_master_owner'),
    ('m108_master_private.m121_master_bootstrap_for_staff(text)',true,true,'m108_master_owner'),
    ('m108_master_private.m116_master_list_for_staff(text,text)',true,true,'m108_master_owner'),
    ('m124_student_private.m124_guarded_student_create(text,text,text,text,text,boolean,text,integer)',true,true,'m124_student_owner'),
    ('m124_student_private.m126_guarded_student_mutate(text,uuid,text,text,text,text,text,boolean,boolean,bigint,text,integer)',true,true,'m124_student_owner'),
    ('m124_student_private.m128_scoped_student_read(text,uuid,integer)',true,true,'m124_student_owner'),
    ('m124_student_private.m129_scoped_student_list(text,uuid,integer,integer)',true,true,'m124_student_owner'),
    ('m124_student_private.m134_student_bootstrap_for_staff(text)',true,true,'m124_student_owner'),
    ('m136_maintenance_private.enforce_student_write_barrier()',true,false,'m136_maintenance_owner')
  ) as v(signature,is_definer,service_execute,required_owner) loop
    fn:=to_regprocedure(expected.signature);
    if fn is null then raise exception 'M137_RPC_MISSING: %',expected.signature;end if;
    if not exists(select 1 from pg_proc p join pg_roles o on o.oid=p.proowner where p.oid=fn
      and p.prosecdef=expected.is_definer
      and (expected.required_owner is null or o.rolname=expected.required_owner)
      and exists(select 1 from unnest(p.proconfig) s where replace(s,' ','')='search_path=pg_catalog,pg_temp'))
      or has_function_privilege('anon',fn,'EXECUTE') or has_function_privilege('authenticated',fn,'EXECUTE')
      or has_function_privilege('service_role',fn,'EXECUTE') is distinct from expected.service_execute
      or exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        where p.oid=fn and acl.grantee=0 and acl.privilege_type='EXECUTE')
    then raise exception 'M137_RPC_PRIVILEGE_DRIFT: %',expected.signature;end if;
  end loop;
  raise notice 'M137_RPC_CATALOG_25_BOUNDARIES_PASS';
  if to_regprocedure('public.m117_lookup_active_staff_by_oidc_subject(text)') is not null then
    raise exception 'M137_DIRECTORY_FINDING_CHANGED_REVIEW_REQUIRED';end if;
  foreach r in array array['m108_master_owner','m124_student_owner','m136_maintenance_owner'] loop
    select oid into role_oid from pg_roles where rolname=r and not rolcanlogin and not rolsuper and not rolbypassrls
      and not rolcreaterole and not rolcreatedb and not rolinherit;
    if role_oid is null or pg_has_role('service_role',role_oid,'MEMBER')
      or pg_has_role('anon',role_oid,'MEMBER') or pg_has_role('authenticated',role_oid,'MEMBER')
    then raise exception 'M137_OWNER_DRIFT: %',r;end if;
  end loop;
  foreach t in array array['m108_master_private','m124_student_private','m136_maintenance_private'] loop
    if has_schema_privilege('anon',t,'USAGE') or has_schema_privilege('authenticated',t,'USAGE')
      or has_schema_privilege('service_role',t,'CREATE')
    then raise exception 'M137_PRIVATE_SCHEMA_DRIFT: %',t;end if;
  end loop;
  if has_schema_privilege('service_role','m136_maintenance_private','USAGE') then raise exception 'M137_CONTROL_SCHEMA_VISIBLE';end if;
  foreach t in array array['public.students','public.teachers','public.subjects','public.journals',
    'public.journal_students','public.counselor_reports','public.student_academic_profiles',
    'public.student_monthly_attitudes','public.student_report_draft_archives','public.m045_oidc_attempts',
    'public.m047_staff_sessions','m042_audit_prototype.staff_identities','public.m049_staff_student_scopes',
    'public.m059_student_write_gates','public.m082_master_epoch','public.m107_master_global_grants',
    'public.m124_student_create_grants','public.m124_student_create_audits','public.m126_student_mutation_audits'] loop
    if not exists(select 1 from pg_class where oid=to_regclass(t) and relrowsecurity)
    then raise exception 'M137_RLS_DRIFT: %',t;end if;
    foreach r in array array['anon','authenticated'] loop
      foreach act in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
        if has_any_column_privilege(r,t,act) then raise exception 'M137_BROWSER_COLUMN_GRANT: % % %',r,t,act;end if;
      end loop;
      if has_table_privilege(r,t,'DELETE') or has_table_privilege(r,t,'TRUNCATE')
      then raise exception 'M137_BROWSER_TABLE_GRANT: % %',r,t;end if;
    end loop;
  end loop;
  raise notice 'M137_RLS_AND_BROWSER_ACL_19_TABLES_PASS';
  foreach t in array array['public.m047_staff_sessions','m042_audit_prototype.staff_identities',
    'public.m049_staff_student_scopes','public.m124_student_create_grants'] loop
    foreach act in array array['SELECT','INSERT','UPDATE'] loop
      if has_any_column_privilege('service_role',t,act) then raise exception 'M137_RAW_IDENTITY_GRANT: % %',t,act;end if;
    end loop;
    if has_table_privilege('service_role',t,'DELETE') or has_table_privilege('service_role',t,'TRUNCATE')
    then raise exception 'M137_RAW_IDENTITY_DML: %',t;end if;
  end loop;
  if has_any_column_privilege('service_role','public.students','INSERT')
    or has_any_column_privilege('service_role','public.students','UPDATE')
    or has_table_privilege('service_role','public.students','DELETE')
    or has_table_privilege('service_role','public.students','TRUNCATE')
    or not has_table_privilege('service_role','public.students','SELECT')
    or not exists(select 1 from pg_trigger where tgrelid='public.students'::regclass and tgname='m136_student_write_barrier' and tgenabled='A')
    or exists(select 1 from m136_maintenance_private.student_write_control where singleton and writes_open)
    or not exists(select 1 from m136_maintenance_private.student_write_control where singleton and not writes_open)
  then raise exception 'M137_STUDENT_BARRIER_DRIFT';end if;
  foreach t in array array['m124_session_lock_only','m124_staff_lock_only','m124_grant_lock_only','m124_epoch_lock_only','m126_scope_lock_only'] loop
    if not exists(select 1 from pg_policy where polname=t and polcmd='w'
      and (select oid from pg_roles where rolname='m124_student_owner')=any(polroles)
      and pg_get_expr(polwithcheck,polrelid)='false')
    then raise exception 'M137_LOCK_POLICY_DRIFT: %',t;end if;
  end loop;
  if not has_column_privilege('service_role','public.m045_oidc_attempts','code_verifier','SELECT')
    or not has_table_privilege('service_role','public.m045_oidc_attempts','INSERT')
    or not has_table_privilege('service_role','public.m045_oidc_attempts','DELETE')
    or has_any_column_privilege('service_role','public.m045_oidc_attempts','UPDATE')
  then raise exception 'M137_ATTEMPT_PRIVILEGE_FINDING_CHANGED';end if;
  raise notice 'M137_KNOWN_BLOCKERS: M047_EXECUTE_REVOKED; M117_LOOKUP_ABSENT; M045_RAW_VERIFIER_ACCESS';
  raise notice 'M137_OWNER_LOCK_AND_CLOSED_BARRIER_PASS';
end;
$review$;
-- Record actual effective source-table ACLs; this is not a proof all writers
-- are closed. Read-only catalog metadata, not student/report rows.
select jsonb_agg(jsonb_build_object('table',n,'select',has_any_column_privilege('service_role',n,'SELECT'),
  'insert',has_any_column_privilege('service_role',n,'INSERT'),'update',has_any_column_privilege('service_role',n,'UPDATE'),
  'delete',has_table_privilege('service_role',n,'DELETE'),'truncate',has_table_privilege('service_role',n,'TRUNCATE')) order by n)
  as m137_source_acl_matrix
from unnest(array['public.students','public.teachers','public.subjects','public.journals','public.journal_students',
  'public.counselor_reports','public.student_academic_profiles','public.student_monthly_attitudes',
  'public.student_report_draft_archives']) n;
rollback;
