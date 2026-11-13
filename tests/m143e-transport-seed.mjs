// Emits ONLY synthetic data into the disposable clean DB, after historical equality checks.
import {student,legacyId,actor,digest,snapshot} from './m143e-clean-http-harness.mjs';
import {snapshotDigest} from '../server/api/_lib/studentReportDraftArchives.js';
const literal=s=>"'"+s.replaceAll("'","''")+"'";
console.log("insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values ('"+actor+"','oidc:"+'2'.repeat(64)+"','academic_admin',true);");
console.log("insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values ('"+actor+"','"+student+"','manage');");
console.log("select public.m138_issue_staff_session('"+digest+"','"+actor+"','oidc:"+'2'.repeat(64)+"','academic_admin');");
console.log("update m136_maintenance_private.source_write_control set writes_open=true where source='academic'; update m136_maintenance_private.archive_write_control set writes_open=true where singleton;");
console.log("insert into public.student_report_draft_archives(id,student_id,report_month,snapshot_hash,snapshot_data,status,digest_scheme) values ('"+legacyId+"','"+student+"','2026-01-01','"+snapshotDigest(snapshot)+"',"+literal(JSON.stringify(snapshot))+"::jsonb,'draft','legacy-node-v1');");

import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
import {password,teacher,subject,login} from './m143g-teacher-harness.mjs';
console.log("update m143_teacher_private.accounts set password_hash="+literal(createAdminPasswordHash(password))+",enabled=true where login="+literal(login)+";");
console.log("insert into m143_teacher_private.assignments(teacher_id,student_id,subject_id,report_month,enabled) values ('"+teacher+"','"+student+"','"+subject+"','2027-07-01',true);");
console.log("update m136_maintenance_private.source_write_control set writes_open=true where source='journal';");
