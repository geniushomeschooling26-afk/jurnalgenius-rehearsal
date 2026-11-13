-- Disposable synthetic operator workflow only, after all prior runtime tests.
begin;
update m136_maintenance_private.master_write_control set writes_open=true where singleton;
insert into public.teachers(id,code,name) values('10000000-0000-4000-8000-000000001441','m143-ops-teacher','M143 Operations Teacher');
update m136_maintenance_private.master_write_control set writes_open=false where singleton;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001441','oidc:'||repeat('7',64),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000001441','20000000-0000-4000-8000-000000000143','manage');
set local role service_role;
do $closed$
declare d text:=encode(sha256(convert_to('m143k-operator','UTF8')),'hex');t uuid:='10000000-0000-4000-8000-000000001441';
begin
 if not public.m138_issue_staff_session(d,'47000000-0000-4000-8000-000000001441','oidc:'||repeat('7',64),'academic_admin') then raise exception 'M143TA_ISSUE';end if;
 if public.m143_teacher_admin(d,'read_account',t,null,null,null,null,null,null,null,null)->>'code' is distinct from 'TEACHER_ADMIN_BLOCKED' then raise exception 'M143TA_NOT_CLOSED';end if;
end;$closed$;
reset role;
update m143_teacher_admin_private.control set enabled=true where singleton;
set local role service_role;
do $denied$
declare d text:=encode(sha256(convert_to('m143k-operator','UTF8')),'hex');t uuid:='10000000-0000-4000-8000-000000001441';
begin
 if public.m143_teacher_admin(d,'read_account',t,null,null,null,null,null,null,null,null)->>'code' is distinct from 'TEACHER_ADMIN_SCOPE_DENIED' then raise exception 'M143TA_TEACHER_SCOPE';end if;
end;$denied$;
reset role;
insert into m143_teacher_admin_private.teacher_scopes(staff_id,teacher_id,enabled) values('47000000-0000-4000-8000-000000001441','10000000-0000-4000-8000-000000001441',true);
set local role service_role;
do $account$
declare d text:=encode(sha256(convert_to('m143k-operator','UTF8')),'hex');t uuid:='10000000-0000-4000-8000-000000001441';s uuid:='20000000-0000-4000-8000-000000000143';sub uuid:='30000000-0000-4000-8000-000000001433';v jsonb;
 h text:='scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86);
begin
 v:=public.m143_teacher_admin(d,'read_account',t,null,null,null,null,null,null,null,null);
 if v->>'revision' is distinct from '-1' or v?'passwordHash' then raise exception 'M143TA_READ_ABSENT %',v;end if;
 v:=public.m143_teacher_admin(d,'provision',t,null,null,null,'m143-ops-teacher',h,null,-1,'m143k-provision');
 if v->>'revision' is distinct from '0' or v->>'enabled' is distinct from 'false' then raise exception 'M143TA_PROVISION %',v;end if;
 if public.m143_teacher_session('lookup','m143-ops-teacher',null,null) is not null then raise exception 'M143TA_INITIAL_LOGIN';end if;
 if public.m143_teacher_admin(d,'status',t,null,null,null,null,null,true,1,'m143k-stale-enable')->>'code' is distinct from 'STALE_REVISION' then raise exception 'M143TA_CAS';end if;
 v:=public.m143_teacher_admin(d,'status',t,null,null,null,null,null,true,0,'m143k-enable');
 if v->>'revision' is distinct from '1' or v->>'enabled' is distinct from 'true' then raise exception 'M143TA_ENABLE %',v;end if;
 if public.m143_teacher_admin(d,'assignment',t,s,sub,'2027-12-01',null,null,true,-1,'m143k-subject-denied')->>'code' is distinct from 'TEACHER_ADMIN_SCOPE_DENIED' then raise exception 'M143TA_SUBJECT_SCOPE';end if;
end;$account$;
reset role;
insert into m143_teacher_admin_private.subject_scopes(staff_id,teacher_id,subject_id,enabled) values('47000000-0000-4000-8000-000000001441','10000000-0000-4000-8000-000000001441','30000000-0000-4000-8000-000000001433',true);
set local role service_role;
do $workflow$
declare d text:=encode(sha256(convert_to('m143k-operator','UTF8')),'hex');td text:=encode(sha256(convert_to('m143k-teacher-old','UTF8')),'hex');td2 text:=encode(sha256(convert_to('m143k-teacher-new','UTF8')),'hex');
 t uuid:='10000000-0000-4000-8000-000000001441';s uuid:='20000000-0000-4000-8000-000000000143';s2 uuid:='20000000-0000-4000-8000-000000001433';sub uuid:='30000000-0000-4000-8000-000000001433';m date:='2027-12-01';v jsonb;
 h text:='scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86);h2 text:='scrypt-v1:16384:8:1:'||repeat('C',22)||':'||repeat('D',86);
 j jsonb:='{"sessionKey":"m143k-ops-journal","tanggal":"2027-12-03","materiPelajaran":"Operator enrolled journal","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","catatanAkademis":"Note","catatanSikap":"Good","nilai":"90"}]}';
 constraint_hit text;
begin
 if public.m143_teacher_admin(d,'read_assignment',t,s2,sub,m,null,null,null,null,null)->>'code' is distinct from 'TEACHER_ADMIN_SCOPE_DENIED' then raise exception 'M143TA_STUDENT_SCOPE';end if;
 v:=public.m143_teacher_admin(d,'read_assignment',t,s,sub,m,null,null,null,null,null);
 if v->>'revision' is distinct from '-1' or v->>'subjectId' is distinct from sub::text then raise exception 'M143TA_ASSIGNMENT_READ %',v;end if;
 v:=public.m143_teacher_admin(d,'assignment',t,s,sub,m,null,null,true,-1,'m143k-assign');
 if v->>'revision' is distinct from '0' or v->>'enabled' is distinct from 'true' then raise exception 'M143TA_ASSIGN %',v;end if;
 if public.m143_teacher_session('issue','m143-ops-teacher',h,td)->>'issued' is distinct from 'true' then raise exception 'M143TA_TEACHER_ISSUE';end if;
 if jsonb_array_length(public.m143_teacher_read(td,'roster',m,sub,null,null)->'rows')<>1 then raise exception 'M143TA_ROSTER';end if;
 if public.m143_teacher_write(td,'create',j,0,'m143k-teacher-write',sub)->>'success' is distinct from 'true' then raise exception 'M143TA_WRITE';end if;
 begin
  perform public.m143_teacher_admin(d,'reset',t,null,null,null,null,h2,null,1,'m143k-provision');
  raise exception 'M143TA_DUPLICATE_AUDIT_NOT_REJECTED';
 exception when unique_violation then
  get stacked diagnostics constraint_hit=CONSTRAINT_NAME;
  if constraint_hit<>'m143_teacher_admin_audits_pkey' then raise;end if;
 end;
 v:=public.m143_teacher_admin(d,'read_account',t,null,null,null,null,null,null,null,null);
 if v->>'revision' is distinct from '1' or v->>'enabled' is distinct from 'true' or v?'passwordHash' or public.m143_teacher_read(td,'bootstrap',null,null,null,null) is null then raise exception 'M143TA_RESET_ROLLBACK';end if;
 v:=public.m143_teacher_admin(d,'reset',t,null,null,null,null,h2,null,1,'m143k-reset');
 if v->>'revision' is distinct from '2' or v->>'enabled' is distinct from 'false' then raise exception 'M143TA_RESET %',v;end if;
 if public.m143_teacher_read(td,'bootstrap',null,null,null,null) is not null or public.m143_teacher_session('issue','m143-ops-teacher',h2,td2) is not null then raise exception 'M143TA_RESET_REVOKE';end if;
 v:=public.m143_teacher_admin(d,'status',t,null,null,null,null,null,true,2,'m143k-reenable');
 if v->>'revision' is distinct from '3' then raise exception 'M143TA_REENABLE %',v;end if;
 if public.m143_teacher_session('issue','m143-ops-teacher',h,td2) is not null or public.m143_teacher_session('issue','m143-ops-teacher',h2,td2)->>'issued' is distinct from 'true' or public.m143_teacher_read(td,'bootstrap',null,null,null,null) is not null then raise exception 'M143TA_NEW_PASSWORD';end if;
 if public.m143_teacher_admin(d,'assignment',t,s,sub,m,null,null,false,-1,'m143k-stale-grant')->>'code' is distinct from 'STALE_REVISION' then raise exception 'M143TA_GRANT_CAS';end if;
 v:=public.m143_teacher_admin(d,'assignment',t,s,sub,m,null,null,false,0,'m143k-unassign');
 if v->>'revision' is distinct from '1' or v->>'enabled' is distinct from 'false' then raise exception 'M143TA_UNASSIGN %',v;end if;
 if public.m143_teacher_write(td2,'replace',j||jsonb_build_object('originalSessionKey','m143k-ops-journal'),0,'m143k-denied-replace',sub)->>'code' is distinct from 'TEACHER_SCOPE_DENIED' then raise exception 'M143TA_REVOKED_ASSIGNMENT';end if;
 if not public.m138_revoke_staff_session(d) or public.m143_teacher_admin(d,'read_account',t,null,null,null,null,null,null,null,null)->>'code' is distinct from 'TEACHER_ADMIN_SCOPE_DENIED' then raise exception 'M143TA_STAFF_REVOKED';end if;
 if public.m143_teacher_session('revoke',null,null,td2)->>'revoked' is distinct from 'true' then raise exception 'M143TA_TEACHER_REVOKE';end if;
end;$workflow$;
reset role;
update m143_teacher_admin_private.control set enabled=false where singleton;
do $audit$
begin
 if (select count(*) from public.m143_teacher_admin_audits where teacher_id='10000000-0000-4000-8000-000000001441')<>6 or exists(select 1 from public.m143_teacher_admin_audits where teacher_id='10000000-0000-4000-8000-000000001441' and actor_id<>'47000000-0000-4000-8000-000000001441') then raise exception 'M143TA_AUDIT';end if;
 if exists(select 1 from m143_teacher_private.sessions where teacher_id='10000000-0000-4000-8000-000000001441' and revoked_at is null) then raise exception 'M143TA_ACTIVE_SESSION';end if;
end;$audit$;
commit;
\echo M-143E1 runtime PASS: scoped provision, enable, exact assignment, real teacher write, reset rollback, reset revoke, reenable, deny stale/removed scope and audit
