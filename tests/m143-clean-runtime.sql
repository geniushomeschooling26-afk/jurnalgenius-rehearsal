-- M-143A operator actions below are synthetic rehearsal only, NOT migration.
begin;
set local role service_role;
do $check$
begin
 if public.m142_admin_navigation(repeat('a',64),'bootstrap',null,null)->>'code' is distinct from 'ADMIN_BLOCKED' then raise exception 'M143_ADMIN_NOT_CLOSED';end if;
 if public.m140_guarded_counselor_write(repeat('c',64),'create','{"studentId":"20000000-0000-4000-8000-000000000143","month":"2027-01-01","behaviorDescription":"Note","followUpPlan":"Plan"}','m143-closed')->>'code' is distinct from 'COUNSELOR_WRITES_BLOCKED' then raise exception 'M143_WRITER_NOT_CLOSED';end if;
 if public.m138_lookup_staff('oidc:'||repeat('b',64)) is not null then raise exception 'M143_UNKNOWN_STAFF';end if;
end;$check$;
reset role;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000000143','oidc:'||repeat('b',64),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000000143','manage');
insert into m140_counselor_private.admin_scopes(staff_id,teacher_id,enabled) values('47000000-0000-4000-8000-000000000143','10000000-0000-4000-8000-000000000143',true);
update m140_counselor_private.admin_control set enabled=true where singleton;
update m140_counselor_private.control set writes_open=true where singleton;
set local role service_role;
do $check$
declare t uuid:='10000000-0000-4000-8000-000000000143';s uuid:='20000000-0000-4000-8000-000000000143';actor uuid:='47000000-0000-4000-8000-000000000143';d text:=repeat('a',64);c text:=repeat('c',64);
 h text:='scrypt-v1:16384:8:1:NeNHvBvan3VCjVPLTGyTVg:rwgwc2W0EVVGVUVzarGK9YzjOoJFiMXnUXoXBvvUvBaZw8YKtXc_JaeVRKR0qxQGZAqVt96B_LkAWchFx50JHg';v jsonb;rid uuid;
begin
 if not public.m138_issue_staff_session(d,actor,'oidc:'||repeat('b',64),'academic_admin') then raise exception 'M143_STAFF_ISSUE';end if;
 if public.m142_admin_navigation(d,'teachers',null,null)#>>'{rows,0,id}' is distinct from t::text then raise exception 'M143_NAV_SCOPE';end if;
 v:=public.m142_admin(d,'provision',t,null,null,'m143.counselor',h,null,-1,'m143-provision');
 if v->>'success' is distinct from 'true' or v->>'enabled' is distinct from 'false' then raise exception 'M143_PROVISION %',v;end if;
 v:=public.m142_admin(d,'status',t,null,null,null,null,true,0,'m143-enable');
 if v->>'revision' is distinct from '1' then raise exception 'M143_ENABLE %',v;end if;
 v:=public.m142_admin(d,'grant',t,s,'2027-01-01',null,null,true,-1,'m143-grant');
 if v->>'revision' is distinct from '0' then raise exception 'M143_GRANT %',v;end if;
 v:=public.m141_session('issue','m143.counselor',h,c);
 if v->>'issued' is distinct from 'true' then raise exception 'M143_COUNSELOR_ISSUE';end if;
 v:=public.m140_guarded_counselor_write(c,'create',jsonb_build_object('studentId',s,'month','2027-01-01','behaviorDescription','New note','followUpPlan','New plan'),'m143-create');
 if v->>'success' is distinct from 'true' then raise exception 'M143_CREATE %',v;end if;rid:=(v#>>'{data,id}')::uuid;
 v:=public.m140_guarded_counselor_write(c,'submit',jsonb_build_object('reportId',rid,'expectedVersion',1),'m143-submit');
 if v#>>'{data,status}' is distinct from 'submitted' then raise exception 'M143_SUBMIT %',v;end if;
 if public.m141_read(c,'detail','2027-01-01',s,null)#>>'{rows,0,report,status}' is distinct from 'submitted' then raise exception 'M143_READ';end if;
 v:=public.m142_admin(d,'status',t,null,null,null,null,false,1,'m143-disable');
 if v->>'revision' is distinct from '2' or public.m141_read(c,'bootstrap',null,null,null) is not null then raise exception 'M143_REVOKE %',v;end if;
 if not public.m138_revoke_staff_session(d) then raise exception 'M143_STAFF_REVOKE';end if;
 if public.m142_admin_navigation(d,'teachers',null,null)->>'code' is distinct from 'ADMIN_SCOPE_DENIED' then raise exception 'M143_REPLAY';end if;
end;$check$;
reset role;
update m140_counselor_private.control set writes_open=false where singleton;
update m140_counselor_private.admin_control set enabled=false where singleton;
do $check$
begin
 if (select count(*) from public.m140_counselor_write_audits)<>2 or (select count(*) from public.m142_counselor_admin_audits)<>4 then raise exception 'M143_AUDIT_COUNTS';end if;
 if (select count(*) from public.student_report_draft_archives)<>1 then raise exception 'M143_ARCHIVE_CHANGED';end if;
end;$check$;
commit;
\echo M-143A runtime PASS: actual restricted role staff/counselor lifecycle, submitted report, audit and deny-first closure
