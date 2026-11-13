// SQL emitter invoked only by the isolated rehearsal runner AFTER earlier runtime proofs.
import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
import {student,teacher,subject,staffId,staffDigest,month,counselorLogin,counselorPassword} from './m143i-fullstack-data.mjs';
const q=s=>"'"+s.replaceAll("'","''")+"'";
console.log("begin;");
console.log("insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values ("+q(staffId)+",'oidc:"+'9'.repeat(64)+"','academic_admin',true);");
console.log("insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values ("+q(staffId)+","+q(student)+",'manage');");
console.log("insert into public.m124_student_create_grants(staff_id,category,grant_kind) values ("+q(staffId)+",'SMA','manage');");
console.log("do $$begin if not public.m138_issue_staff_session("+q(staffDigest)+","+q(staffId)+",'oidc:"+'9'.repeat(64)+"','academic_admin') then raise exception 'M143D4_STAFF_ISSUE';end if;end$$;");
console.log("insert into m143_teacher_private.assignments(teacher_id,student_id,subject_id,report_month,enabled) values ("+q(teacher)+","+q(student)+","+q(subject)+","+q(month+'-01')+",true);");
console.log("update m140_counselor_private.accounts set password_hash="+q(createAdminPasswordHash(counselorPassword))+",enabled=true where login="+q(counselorLogin)+";");
console.log("insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled) values ("+q(teacher)+","+q(student)+","+q(month+'-01')+",true);");
console.log("update m140_counselor_private.control set writes_open=true where singleton;");
console.log("do $$begin if not exists(select 1 from m140_counselor_private.accounts where login="+q(counselorLogin)+" and enabled) or not exists(select 1 from m143_teacher_private.accounts where teacher_id="+q(teacher)+" and enabled) then raise exception 'M143D4_ENROLLMENT';end if;end$$;");
console.log("commit;");
