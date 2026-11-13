-- Synthetic fixture; every authorization mutation rolled back.
begin;
do $check$
declare
 a uuid:=gen_random_uuid(); auditor uuid:=gen_random_uuid();
 d text:=encode(sha256(convert_to('m143t:runtime:admin:'||a::text,'UTF8')),'hex');
 ad text:=encode(sha256(convert_to('m143t:runtime:auditor:'||auditor::text,'UTF8')),'hex');
 sub text:='oidc:'||encode(sha256(convert_to('m143t:runtime:subject:'||a::text,'UTF8')),'hex');
 asub text:='oidc:'||encode(sha256(convert_to('m143t:runtime:subject:'||auditor::text,'UTF8')),'hex');
 h jsonb; issued timestamptz; expired_created timestamptz;
begin
 insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active)
 values(a,sub,'academic_admin',true),(auditor,asub,'academic_auditor',true);
 if public.m138_issue_staff_session(d,a,sub,'academic_admin') is distinct from true then raise exception 'M143T_ADMIN_ISSUE';end if;
 if public.m138_issue_staff_session(ad,auditor,asub,'academic_auditor') is distinct from false then raise exception 'M143T_AUDITOR_ISSUE';end if;
 -- The real issuer denies auditors. Inject an otherwise valid auditor session
 -- only inside this rollback fixture, so role denial is not vacuous.
 issued:=clock_timestamp();
 insert into public.m047_staff_sessions(session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at)
 select ad,id,role,m047_auth_epoch,issued,issued+interval '1 hour' from m042_audit_prototype.staff_identities where id=auditor;
 if not exists(select 1 from public.m047_staff_sessions where session_digest=ad and issued_role='academic_auditor' and revoked_at is null and expires_at>clock_timestamp()) then raise exception 'M143T_AUDITOR_FIXTURE';end if;
 select created_at into issued from public.m047_staff_sessions where session_digest=d;
 if not found then raise exception 'M143T_SESSION_FIXTURE';end if;
 if public.m143_operator_health(d,'bootstrap') is not null or public.m143_operator_health(d,'health') is not null then raise exception 'M143T_NO_GRANT';end if;
 insert into m143_operator_private.grants(staff_id,enabled) values(a,true),(auditor,true);
 if public.m143_operator_health(d,'bootstrap') is distinct from '{"success":true}'::jsonb then raise exception 'M143T_BOOT';end if;
 h:=public.m143_operator_health(d,'health');
 if h is distinct from jsonb_build_object('success',true,'health',public.m143_sheet_operator_health()) then raise exception 'M143T_AGGREGATE';end if;
 if public.m143_operator_health(ad,'health') is not null or public.m143_operator_health(d,'write') is not null then raise exception 'M143T_ROLE_ACTION';end if;
 update m143_operator_private.grants set enabled=false where staff_id=a;
 if public.m143_operator_health(d,'health') is not null then raise exception 'M143T_REVOKED_GRANT';end if;
 update m143_operator_private.grants set enabled=true where staff_id=a;
 update public.m047_staff_sessions set revoked_at=clock_timestamp() where session_digest=d;
 if public.m143_operator_health(d,'health') is not null then raise exception 'M143T_REVOKED_SESSION';end if;
 expired_created:=clock_timestamp()-interval '2 hours';
 update public.m047_staff_sessions set revoked_at=null,created_at=expired_created,expires_at=expired_created+interval '1 hour' where session_digest=d;
 if public.m143_operator_health(d,'health') is not null then raise exception 'M143T_EXPIRED';end if;
 update public.m047_staff_sessions set created_at=issued,expires_at=issued+interval '1 hour' where session_digest=d;
 if public.m143_operator_health(d,'bootstrap') is distinct from '{"success":true}'::jsonb then raise exception 'M143T_RESTORED_SESSION';end if;
 update m042_audit_prototype.staff_identities set active=false where id=a;
 if public.m143_operator_health(d,'health') is not null then raise exception 'M143T_INACTIVE';end if;
 update m042_audit_prototype.staff_identities set active=true where id=a;
 if public.m143_operator_health(d,'health') is not null then raise exception 'M143T_STALE_EPOCH';end if;
end;$check$;
rollback;
\echo M-143E3C4B runtime PASS: explicit grant, exact aggregate, role, grant revoke, session revoke, expiry, inactive and epoch denial
