-- Synthetic test enrollment only; never part of migration.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001432','oidc:'||repeat('d',64),'academic_admin',true);
insert into public.m124_student_create_grants(staff_id,category,grant_kind) values('47000000-0000-4000-8000-000000001432','SMA','manage');
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000001432','20000000-0000-4000-8000-000000000143','manage');
insert into public.m107_master_global_grants(staff_id,resource,grant_kind) values('47000000-0000-4000-8000-000000001432','teacher','manage'),('47000000-0000-4000-8000-000000001432','subject','manage');
set local role service_role;
do $closed$
declare d text:=repeat('e',64); actor uuid:='47000000-0000-4000-8000-000000001432';
begin
 if not public.m138_issue_staff_session(d,actor,'oidc:'||repeat('d',64),'academic_admin') then raise exception 'M143B_STAFF_ISSUE';end if;
 begin
  perform public.m125_student_create_with_row(d,'M143-BLOCKED','Blocked Student','SMA','SMA',false,'m143b-blocked-student');
  raise exception 'M143B_STUDENT_OPEN';
 exception when sqlstate '55000' then null;end;
 begin
  perform public.m113_master_write_with_row(d,'teacher','create',null,'m143-blocked','Blocked Teacher',null,0,'m143b-blocked-teacher');
  raise exception 'M143B_MASTER_OPEN';
 exception when sqlstate '55000' then null;end;
end;$closed$;
reset role;
update m136_maintenance_private.student_write_control set writes_open=true where singleton;
update m136_maintenance_private.master_write_control set writes_open=true where singleton;
set local role service_role;
do $test$
declare d text:=repeat('e',64); s uuid:='20000000-0000-4000-8000-000000000143';t uuid:='10000000-0000-4000-8000-000000000143';v jsonb;new_s uuid;new_t uuid;sub uuid;
begin
 if public.m134_student_bootstrap_for_staff(d)->>'role' is distinct from 'academic_admin' then raise exception 'M143B_BOOTSTRAP';end if;
 if public.m121_master_bootstrap_for_staff(d)->>'masterEpoch' is distinct from '0' then raise exception 'M143B_MASTER_BOOTSTRAP';end if;
 if public.m128_scoped_student_read(d,s)->>'gateRevision' is distinct from '0' then raise exception 'M143B_READ';end if;
 if public.m129_scoped_student_list(d,null,20)#>>'{records,0,id}' is distinct from s::text then raise exception 'M143B_LIST';end if;
 v:=public.m125_student_create_with_row(d,'M143-NEW','New Student','SMA','SMA',true,'m143b-create-student');
 if v->>'success' is distinct from 'true' or v->>'gateRevision' is distinct from '0' then raise exception 'M143B_CREATE %',v;end if;
 new_s:=(v->>'studentId')::uuid;
 if public.m128_scoped_student_read(d,new_s)->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143B_NO_AUTO_GRANT';end if;
 if public.m125_student_create_with_row(d,'M143-NEW','Duplicate Student','SMA','SMA',false,'m143b-duplicate')->>'code' is distinct from 'STUDENT_DUPLICATE' then raise exception 'M143B_DUPLICATE';end if;
 if public.m125_student_create_with_row(d,'M143-SD','Wrong Category','SD','SD',false,'m143b-wrong-category')->>'code' is distinct from 'STAFF_CREATE_DENIED' then raise exception 'M143B_CATEGORY';end if;
 v:=public.m126_guarded_student_mutate(d,s,'update','M143-S','Updated Student','SMA','SMA',false,null,0,'m143b-update');
 if v->>'gateRevision' is distinct from '1' then raise exception 'M143B_UPDATE %',v;end if;
 if public.m126_guarded_student_mutate(d,s,'status',null,null,null,null,null,false,0,'m143b-stale')->>'code' is distinct from 'STALE_REVISION' then raise exception 'M143B_STALE';end if;
 if public.m126_guarded_student_mutate(d,s,'update','M143-S','Updated Student','SD','SD',false,null,1,'m143b-move')->>'code' is distinct from 'STAFF_CATEGORY_DENIED' then raise exception 'M143B_MOVE_SCOPE';end if;
 begin
  perform public.m126_guarded_student_mutate(d,s,'status',null,null,null,null,null,false,1,'m143b-update');
  raise exception 'M143B_AUDIT_DUPLICATE_NOT_REJECTED';
 exception when unique_violation then null;end;
 if public.m128_scoped_student_read(d,s)->>'gateRevision' is distinct from '1' then raise exception 'M143B_AUDIT_ROLLBACK';end if;
 v:=public.m126_guarded_student_mutate(d,s,'status',null,null,null,null,null,false,1,'m143b-status');
 if v->>'gateRevision' is distinct from '2' or v#>>'{studentRecord,isActive}' is distinct from 'false' then raise exception 'M143B_STATUS %',v;end if;
 v:=public.m126_guarded_student_mutate(d,s,'status',null,null,null,null,null,true,2,'m143b-restore');
 if v->>'gateRevision' is distinct from '3' then raise exception 'M143B_RESTORE %',v;end if;
 v:=public.m113_master_write_with_row(d,'teacher','create',null,'m143-new-teacher','New Teacher',null,0,'m143b-create-teacher');
 if v->>'masterEpoch' is distinct from '1' then raise exception 'M143B_TEACHER %',v;end if;new_t:=(v->>'masterId')::uuid;
 v:=public.m113_master_write_with_row(d,'teacher','update',t,'m143-t','Renamed Historical Teacher',null,1,'m143b-rename-teacher');
 if v->>'masterEpoch' is distinct from '2' or v#>>'{affectedStudents,0}' is distinct from s::text or v#>>'{affectedMonths,0}' is distinct from '2026-01-01' then raise exception 'M143B_FANOUT %',v;end if;
 v:=public.m113_master_write_with_row(d,'subject','create',null,'m143-subject','New Subject',null,2,'m143b-create-subject');
 if v->>'masterEpoch' is distinct from '3' then raise exception 'M143B_SUBJECT %',v;end if;sub:=(v->>'masterId')::uuid;
 if public.m113_master_write_with_row(d,'subject','status',sub,null,null,false,2,'m143b-master-stale')->>'code' is distinct from 'VERSION_CONFLICT' then raise exception 'M143B_MASTER_CAS';end if;
 begin
  perform public.m113_master_write_with_row(d,'subject','status',sub,null,null,false,3,'m143b-create-subject');
  raise exception 'M143B_MASTER_AUDIT_DUPLICATE_NOT_REJECTED';
 exception when unique_violation then null;end;
 if public.m121_master_bootstrap_for_staff(d)->>'masterEpoch' is distinct from '3' then raise exception 'M143B_MASTER_AUDIT_ROLLBACK';end if;
 v:=public.m113_master_write_with_row(d,'subject','status',sub,null,null,false,3,'m143b-subject-status');
 if v->>'masterEpoch' is distinct from '4' or v#>>'{masterRecord,isActive}' is distinct from 'false' then raise exception 'M143B_SUBJECT_STATUS %',v;end if;
 if public.m116_master_list_for_staff(d,'teacher')->>'masterEpoch' is distinct from '4' then raise exception 'M143B_MASTER_LIST';end if;
 if not public.m138_revoke_staff_session(d) then raise exception 'M143B_REVOKE';end if;
 if public.m128_scoped_student_read(d,s)->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143B_REPLAY';end if;
end;$test$;
reset role;
update m136_maintenance_private.student_write_control set writes_open=false where singleton;
update m136_maintenance_private.master_write_control set writes_open=false where singleton;
do $check$
begin
 if (select count(*) from public.m124_student_create_audits)<>1 or (select count(*) from public.m126_student_mutation_audits)<>3 or (select count(*) from public.m107_master_write_audits)<>4 then raise exception 'M143B_AUDIT_COUNTS';end if;
 if (select count(*) from public.students)<>(select count(*) from public.m059_student_write_gates) then raise exception 'M143B_GATE_COUNT';end if;
end;$check$;
commit;
\echo M-143B runtime PASS: student scope/CAS/create/status, global master fanout, audit rollback and deny-first closure
