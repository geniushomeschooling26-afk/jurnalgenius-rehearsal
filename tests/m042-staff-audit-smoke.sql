-- M-042: all actors/events are synthetic. Roll back after checks.
-- Run only in isolated CI PostgreSQL after tests/fixtures/m042-staff-audit-prototype.sql.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active)
values
 ('41000000-0000-4000-8000-000000000001','idp:m042-staff-active-001','academic_admin',true),
 ('41000000-0000-4000-8000-000000000002','idp:m042-staff-inactive-002','academic_admin',false),
 ('41000000-0000-4000-8000-000000000003','idp:m042-staff-auditor-003','academic_auditor',true);

do $$
declare n int;
begin
  if not (select relrowsecurity from pg_class
      where oid='m042_audit_prototype.academic_action_events'::regclass)
    or not (select relrowsecurity from pg_class
      where oid='m042_audit_prototype.staff_identities'::regclass)
  then raise exception 'M042_RLS_NOT_ENABLED'; end if;
  if has_table_privilege('anon','m042_audit_prototype.academic_action_events','SELECT')
    or has_table_privilege('anon','m042_audit_prototype.academic_action_events','INSERT')
    or has_table_privilege('authenticated','m042_audit_prototype.academic_action_events','SELECT')
    or has_table_privilege('authenticated','m042_audit_prototype.academic_action_events','INSERT')
    or has_table_privilege('anon','m042_audit_prototype.staff_identities','SELECT')
    or has_table_privilege('authenticated','m042_audit_prototype.staff_identities','SELECT')
    or has_table_privilege('service_role','m042_audit_prototype.academic_action_events','UPDATE')
    or has_table_privilege('service_role','m042_audit_prototype.academic_action_events','DELETE')
  then raise exception 'M042_PRIVILEGE_VIOLATION'; end if;
  if not has_table_privilege('service_role','m042_audit_prototype.academic_action_events','INSERT')
    or not has_table_privilege('service_role','m042_audit_prototype.staff_identities','SELECT')
    or not has_schema_privilege('service_role','m042_audit_prototype','USAGE')
  then raise exception 'M042_SERVICE_PRIVILEGE_MISSING'; end if;
end $$;

set local role service_role;
insert into m042_audit_prototype.academic_action_events(
 actor_id,request_id,login_ref,action,outcome,target_type,target_id,format
) values (
 '41000000-0000-4000-8000-000000000001','m042-first-request',
 repeat('a',24),'draft_export','success','draft_archive',
 '42000000-0000-4000-8000-000000000001','pdf'
);
do $$
declare rejected boolean;
begin
  if (select count(*) from m042_audit_prototype.academic_action_events
    where request_id='m042-first-request')<>1 then
    raise exception 'M042_EVENT_MISSING';
  end if;

  rejected:=false;
  begin
    insert into m042_audit_prototype.academic_action_events
      (actor_id,request_id,login_ref,action,outcome,target_type,target_id,format)
    values ('41000000-0000-4000-8000-000000000002','m042-inactive-request',
      repeat('b',24),'draft_export','success','draft_archive',
      '42000000-0000-4000-8000-000000000002','xlsx');
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'M042_INACTIVE_STAFF_ACCEPTED'; end if;

  rejected:=false;
  begin
    insert into m042_audit_prototype.academic_action_events
      (actor_id,request_id,login_ref,action,outcome,target_type,target_id,decision)
    values ('41000000-0000-4000-8000-000000000003','m042-auditor-request',
      repeat('c',24),'counselor_review','success','counselor_report',
      '42000000-0000-4000-8000-000000000003','verify');
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'M042_AUDITOR_IMPERSONATED_ADMIN'; end if;

  rejected:=false;
  begin
    insert into m042_audit_prototype.academic_action_events
      (actor_id,request_id,login_ref,action,outcome,target_type,target_id,format)
    values ('41000000-0000-4000-8000-000000000001','m042-target-request',
      repeat('a',24),'draft_export','success','student_profile',
      '42000000-0000-4000-8000-000000000001','pdf');
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'M042_WRONG_TARGET_ACCEPTED'; end if;

  rejected:=false;
  begin
    insert into m042_audit_prototype.academic_action_events
      (actor_id,request_id,login_ref,action,outcome,target_type,target_id,format)
    values ('41000000-0000-4000-8000-000000000001','m042-first-request',
      repeat('a',24),'draft_export','success','draft_archive',
      '42000000-0000-4000-8000-000000000001','pdf');
  exception when unique_violation then rejected:=true;
  end;
  if not rejected then raise exception 'M042_DUPLICATE_ACTION_ACCEPTED'; end if;

  rejected:=false;
  begin
    insert into m042_audit_prototype.academic_action_events
      (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
    values ('41000000-0000-4000-8000-000000000001','m042-reused-invalid',
      repeat('a',24),'counselor_review','reused','counselor_report',
      '42000000-0000-4000-8000-000000000001');
  exception when check_violation then rejected:=true;
  end;
  if not rejected then raise exception 'M042_INVALID_REUSED_ACCEPTED'; end if;

  -- Service role lacks UPDATE/DELETE grants in the normal model.
  rejected:=false;
  begin
    delete from m042_audit_prototype.academic_action_events
    where request_id='m042-first-request';
  exception when insufficient_privilege then rejected:=true;
  end;
  if not rejected then raise exception 'M042_DELETE_WAS_PERMITTED'; end if;
end $$;
reset role;

-- Even the schema owner encounters the mutation-deny trigger on existing rows.
do $$
declare blocked boolean:=false;
begin
  begin
    update m042_audit_prototype.academic_action_events
    set outcome='reused' where request_id='m042-first-request';
  exception when check_violation then blocked:=true;
  end;
  if not blocked then raise exception 'M042_IMMUTABLE_TRIGGER_MISSING'; end if;
end $$;

set local role anon;
do $$
declare blocked boolean:=false;
begin
  begin
    insert into m042_audit_prototype.academic_action_events
      (actor_id,request_id,login_ref,action,outcome,target_type,target_id,format)
    values ('41000000-0000-4000-8000-000000000001','m042-anon-request',
      repeat('d',24),'draft_export','success','draft_archive',
      '42000000-0000-4000-8000-000000000001','pdf');
  exception when insufficient_privilege then blocked:=true;
  end;
  if not blocked then raise exception 'M042_ANON_EVENT_INSERT_ACCEPTED'; end if;
end $$;
reset role;
rollback;
