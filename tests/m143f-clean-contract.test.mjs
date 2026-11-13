import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const sql=read('db/rehearsal/m143/005-teacher-journal.sql');
test('M-143D2 independent credentials, no staff or counselor grants, no synthetic data',()=>{
 assert.doesNotMatch(sql,/m049_staff_student_scopes|m047_staff_sessions|m140_counselor_private\.sessions|pg_sleep|p_hold_ms|47000000-0000/);
 assert.match(sql,/primary key\(teacher_id,student_id,subject_id,report_month\)/);
 assert.match(sql,/enabled boolean not null default false/);assert.match(sql,/m143_teacher_account_revoke after update or delete/);
 assert.match(sql,/m140_counselor_epoch=v_session.auth_epoch/);
});
test('M-143D2 identity is session derived, exact old/new tuples and deterministic locks',()=>{
 assert.match(sql,/v_actor:=v_session.teacher_id/);assert.match(sql,/p_payload \? 'kakakPengajar'/);
 assert.match(sql,/v_old_teacher<>v_actor/);assert.match(sql,/select unnest\(v_old_ids\) student_id,v_old_subject subject_id,v_old_month report_month/);
 assert.match(sql,/union all select unnest\(v_new_ids\),v_subject,v_new_month/);assert.match(sql,/a\.report_month=v_assignment.report_month and a.enabled for share/);
 assert.match(sql,/v_recheck_ids is distinct from v_new_ids/);assert.match(sql,/insert into public.m143_teacher_journal_audits/);
});
test('M-143D2 teacher reads own journal and grant-scoped details, private invoker surface',()=>{
 assert.match(sql,/where id=p_journal and teacher_id=t.id for share/);assert.match(sql,/a\.student_id=sid and a\.subject_id=j.subject_id/);
 assert.match(sql,/create function public.m143_teacher_write[\s\S]*?security invoker/);
 assert.match(sql,/revoke all on m143_teacher_private.accounts,m143_teacher_private.sessions,m143_teacher_private.assignments,public.m143_teacher_journal_audits from public,anon,authenticated,service_role/);
});
