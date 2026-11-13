-- M-144B1 disposable PG17 migration-role and membership observer.
begin read only;
do $check$
declare o text; r text;
 owners text[]:=array['m138_auth_owner','m140_counselor_owner','m141_session_owner','m142_counselor_admin_owner','m108_master_owner','m124_student_owner','m136_maintenance_owner','m143_academic_owner','m143_journal_owner','m143_archive_owner','m143_teacher_session_owner','m143_teacher_admin_owner','m143_recap_owner','m143_sheet_enqueue_owner','m143_sheet_worker_owner','m143_sheet_health_owner','m143_delivery_status_owner','m143_operator_health_owner'];
begin
 if current_setting('server_version_num')::integer / 10000 <> 17
    or current_user <> 'postgres' or session_user <> 'postgres'
    or current_setting('createrole_self_grant') <> ''
    or not exists(select 1 from pg_roles where rolname=current_user and rolcreaterole
      and rolcreatedb and rolbypassrls and not rolsuper) then
  raise exception 'M144B1_CONTEXT_DRIFT';
 end if;
 foreach o in array owners loop
  if not exists(select 1 from pg_roles where rolname=o and not rolcanlogin and not rolsuper
    and not rolcreaterole and not rolcreatedb and not rolbypassrls and not rolinherit) then
   raise exception 'M144B1_OWNER_FLAGS %',o;
  end if;
  if not pg_has_role('postgres',o,'SET') or not pg_has_role('postgres',o,'USAGE')
     or not exists(select 1 from pg_auth_members m join pg_roles a on a.oid=m.roleid
       join pg_roles b on b.oid=m.member where a.rolname=o and b.rolname='postgres' and m.admin_option) then
   raise exception 'M144B1_CREATOR_MEMBERSHIP %',o;
  end if;
  if exists(select 1 from pg_auth_members m join pg_roles a on a.oid=m.roleid
    join pg_roles b on b.oid=m.member where a.rolname=o and b.rolname<>'postgres')
    or exists(select 1 from pg_auth_members m join pg_roles b on b.oid=m.member where b.rolname=o) then
   raise exception 'M144B1_UNEXPECTED_MEMBERSHIP %',o;
  end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if pg_has_role(r,o,'MEMBER') or pg_has_role(r,o,'SET') or pg_has_role(r,o,'USAGE') then
    raise exception 'M144B1_APP_MEMBERSHIP % %',r,o;
   end if;
  end loop;
 end loop;
 if exists(select 1 from pg_default_acl d join pg_namespace n on n.oid=d.defaclnamespace
   cross join lateral aclexplode(d.defaclacl) acl
   where d.defaclrole=(select oid from pg_roles where rolname='postgres')
   and n.nspname='public' and d.defaclobjtype in ('r','f')
   and (acl.grantee=0 or acl.grantee in (select oid from pg_roles where rolname in ('anon','authenticated','service_role')))) then
  raise exception 'M144B1_PUBLIC_DEFAULT_ACL';
 end if;
end;$check$;
rollback;
\echo M-144B1 PG17 catalog PASS: 18 restricted owners, migration-admin-only membership, session setting restored, public defaults closed
