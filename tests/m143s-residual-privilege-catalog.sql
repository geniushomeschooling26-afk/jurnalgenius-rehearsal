-- E3C4A disposable-only effective ACL inventory. No objects or grants installed.
begin read only;
do $check$
declare r text; t text; op text; s text; f record; e record; sig text;
 schemas text[]:=array['m042_audit_prototype','m138_auth_private','m140_counselor_private','m108_master_private','m124_student_private','m136_maintenance_private','m143_academic_private','m143_journal_private','m143_archive_private','m143_teacher_private','m143_teacher_admin_private','m143_recap_private','m143_sheet_private','m143_delivery_private','m143_operator_private'];
 owners text[]:=array['m138_auth_owner','m140_counselor_owner','m141_session_owner','m142_counselor_admin_owner','m108_master_owner','m124_student_owner','m136_maintenance_owner','m143_academic_owner','m143_journal_owner','m143_archive_owner','m143_teacher_session_owner','m143_teacher_admin_owner','m143_recap_owner','m143_sheet_enqueue_owner','m143_sheet_worker_owner','m143_sheet_health_owner','m143_delivery_status_owner','m143_operator_health_owner'];
 raw_tables text[]:=array['public.students','public.teachers','public.subjects','public.journals','public.journal_students','public.student_academic_profiles','public.student_monthly_attitudes','public.student_report_draft_archives','public.journal_audit_logs','public.counselor_reports','public.counselor_report_events','public.m059_student_write_gates','public.m082_master_epoch','public.m047_staff_sessions','public.m049_staff_student_scopes','public.m107_master_global_grants','public.m124_student_create_grants','public.m143_teacher_journal_audits','public.m143_teacher_admin_audits'];
 closed_audits text[]:=array['public.m140_counselor_write_audits','public.m142_counselor_admin_audits','public.m107_master_write_audits','public.m124_student_create_audits','public.m126_student_mutation_audits','public.m101_academic_write_audits','public.m104_journal_write_audits'];
 public_rpcs text[]:=array['public.m143_academic_read(text,uuid,text,date)','public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text)','public.m143_teacher_session(text,text,text,text)','public.m143_teacher_write(text,text,jsonb,integer,text,uuid)','public.m143_teacher_read(text,text,date,uuid,uuid,uuid)','public.m143_teacher_admin(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text)','public.m143_teacher_admin_navigation(text,text,uuid,uuid)','public.m143_student_recap(text,uuid,date,uuid,bigint,bigint)','public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text)','public.m143_sheet_reserve(text,uuid,uuid,uuid,integer,text)','public.m143_sheet_operator_health()','public.m143_teacher_delivery_status(text,uuid)','public.m143_operator_health(text,text)'];
 private_count integer:=0;
begin
 foreach s in array schemas loop
  if to_regnamespace(s) is null then raise exception 'M143S_SCHEMA_MISSING %',s;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_schema_privilege(r,s,'CREATE') or (r<>'service_role' and has_schema_privilege(r,s,'USAGE')) then raise exception 'M143S_SCHEMA_ACL % %',s,r;end if;
  end loop;
 end loop;
 foreach s in array owners loop
  if not exists(select 1 from pg_roles where rolname=s and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit and not rolcreaterole and not rolcreatedb) then raise exception 'M143S_OWNER_FLAGS %',s;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if pg_has_role(r,s,'MEMBER') then raise exception 'M143S_OWNER_MEMBERSHIP % %',s,r;end if;
  end loop;
 end loop;
 -- Existing source/control tables and every ordinary table in reviewed private schemas.
 foreach t in array raw_tables||closed_audits loop
  if to_regclass(t) is null then raise exception 'M143S_TABLE_MISSING %',t;end if;
 end loop;
 for f in select c.oid,format('%I.%I',n.nspname,c.relname) as qualified,c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p') and (n.nspname=any(schemas) or c.oid in (select to_regclass(x) from unnest(raw_tables||closed_audits) x))
 loop
  if not f.relrowsecurity then raise exception 'M143S_RLS %',f.qualified;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_any_column_privilege(r,f.oid,'SELECT') then raise exception 'M143S_RAW_READ % %',f.qualified,r;end if;
   foreach op in array array['INSERT','UPDATE','REFERENCES'] loop
    if has_any_column_privilege(r,f.oid,op) then raise exception 'M143S_RAW_DML % % %',f.qualified,r,op;end if;
   end loop;
   foreach op in array array['DELETE','TRUNCATE','TRIGGER'] loop
    if has_table_privilege(r,f.oid,op) then raise exception 'M143S_RAW_DML % % %',f.qualified,r,op;end if;
   end loop;
  end loop;
 end loop;
 -- Exact signatures, including overload rejection. Older milestone RPCs retain their individual catalogs.
 foreach sig in array public_rpcs loop
  if to_regprocedure(sig) is null then raise exception 'M143S_RPC_MISSING %',sig;end if;
 end loop;
 for f in select p.oid,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'm143\_%' escape '\'
 loop
  if not exists(select 1 from unnest(public_rpcs) x where to_regprocedure(x)=f.oid) then raise exception 'M143S_UNREVIEWED_RPC %',f.oid::regprocedure;end if;
  if f.prosecdef or not has_function_privilege('service_role',f.oid,'EXECUTE') or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143S_RPC_ACL %',f.oid::regprocedure;end if;
 end loop;
 for e in select * from (values
  ('m143_academic_private.admin_save_student_academic_profile(uuid,integer,jsonb)','m143_academic_owner',false,false),
  ('m143_academic_private.admin_save_monthly_attitudes(uuid,date,integer,jsonb)','m143_academic_owner',false,false),
  ('m143_academic_private.academic_record(uuid,text,date)','m143_academic_owner',false,false),
  ('m143_academic_private.academic_read(text,uuid,text,date)','m143_academic_owner',true,true),
  ('m143_academic_private.m101_guarded_academic_write(text,uuid,text,date,integer,jsonb,text)','m143_academic_owner',true,true),
  ('m143_journal_private.create_journal_from_payload(jsonb)','m143_journal_owner',false,false),
  ('m143_journal_private.update_journal_from_payload(jsonb)','m143_journal_owner',false,false),
  ('m143_journal_private.m104_guarded_journal_write(text,text,jsonb,integer,text)','m143_journal_owner',true,true),
  ('m143_journal_private.teacher_write(text,text,jsonb,integer,text,uuid)','m143_journal_owner',true,true),
  ('m143_journal_private.teacher_read(text,text,date,uuid,uuid,uuid)','m143_journal_owner',true,true),
  ('m143_archive_private.expected_metadata(jsonb)','m143_archive_owner',false,false),
  ('m143_archive_private.materialize(uuid,date)','m143_archive_owner',false,false),
  ('m143_archive_private.archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text)','m143_archive_owner',true,true),
  ('m143_teacher_private.account_revocation()','m143_teacher_session_owner',true,false),
  ('m143_teacher_private.session_access(text,text,text,text)','m143_teacher_session_owner',true,true),
  ('m143_teacher_admin_private.manage(text,text,uuid,uuid,uuid,date,text,text,boolean,integer,text)','m143_teacher_admin_owner',true,true),
  ('m143_teacher_admin_private.navigation(text,text,uuid,uuid)','m143_teacher_admin_owner',true,true),
  ('m143_recap_private.read_student(text,uuid,date,uuid,bigint,bigint)','m143_recap_owner',true,true),
  ('m143_sheet_private.enqueue_journal()','m143_sheet_enqueue_owner',true,false),
  ('m143_sheet_private.worker_access(text,text,uuid,uuid,uuid,integer,text,uuid,text)','m143_sheet_worker_owner',true,true),
  ('m143_sheet_private.reserve_destination(text,uuid,uuid,uuid,integer,text)','m143_sheet_worker_owner',true,true),
  ('m143_sheet_private.operator_health()','m143_sheet_health_owner',true,true),
  ('m143_delivery_private.teacher_status(text,uuid)','m143_delivery_status_owner',true,true),
  ('m143_operator_private.read_health(text,text)','m143_operator_health_owner',true,true)
 ) as v(signature,owner_name,definer,service_execute)
 loop
  private_count:=private_count+1;
  select p.oid,p.prosecdef,p.proconfig,o.rolname into f from pg_proc p join pg_roles o on o.oid=p.proowner where p.oid=to_regprocedure(e.signature);
  if not found then raise exception 'M143S_PRIVATE_MISSING %',e.signature;end if;
  if f.rolname<>e.owner_name or f.prosecdef is distinct from e.definer or has_function_privilege('service_role',f.oid,'EXECUTE') is distinct from e.service_execute or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or not exists(select 1 from unnest(f.proconfig) c where replace(c,' ','')='search_path=pg_catalog,pg_temp') then raise exception 'M143S_PRIVATE_ACL %',e.signature;end if;
 end loop;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=any(schemas) and n.nspname like 'm143%')<>private_count then raise exception 'M143S_UNREVIEWED_PRIVATE';end if;
end;$check$;
rollback;
\echo M-143E3C4A catalog PASS: 18 restricted roles, 15 schemas, 13 public RPCs, 24 private functions, all seven historical audit read exceptions closed
