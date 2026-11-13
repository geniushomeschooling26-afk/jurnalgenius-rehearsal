import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const s=read('db/rehearsal/m143/006-teacher-administration.sql');
test('M143E1 independent default-off admin with explicit teacher, subject and student scope',()=>{
 assert.match(s,/control values\(true,false\)/);assert.match(s,/teacher_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share/);assert.match(s,/subject_scopes where staff_id=actor and teacher_id=p_teacher and subject_id=p_subject and enabled for share/);assert.match(s,/m049_staff_student_scopes where staff_id=actor and student_id=p_student and grant_kind='manage' for share/);
 assert.doesNotMatch(s,/pg_sleep|p_hold_ms|47000000-0000|insert into m143_teacher_admin_private\.(?:teacher_scopes|subject_scopes)/);
 assert.match(s,/select\(login,teacher_id,enabled,admin_revision\),insert\(login,teacher_id,password_hash,enabled\)/);
 assert.match(s,/public\.m143_teacher_admin[\s\S]*?security invoker/);
});
test('M143E1 deny-first reset and atomic CAS audit; assignment locks precede student gate',()=>{
 assert.match(s,/password_hash=p_hash,enabled=false,admin_revision=old_rev\+1/);assert.match(s,/old_rev<>p_expected/);assert.match(s,/exception when sqlstate 'JG001' then return denied/);
 const assignment=s.indexOf('from m143_teacher_private.assignments where teacher_id=p_teacher');const gate=s.indexOf('from public.m059_student_write_gates',assignment);assert.ok(assignment>0&&gate>assignment);assert.match(s,/insert into public\.m143_teacher_admin_audits/);
 const runner=read('scripts/m143-clean-rehearsal.sh');assert.match(runner,/006-teacher-administration\.sql/);assert.match(runner,/m143k-clean-runtime\.sql/);assert.match(runner,/m143k-clean-catalog\.sql/);
});
