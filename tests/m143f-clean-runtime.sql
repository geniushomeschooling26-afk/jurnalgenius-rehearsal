-- Synthetic teacher enrollment in disposable DB only.
begin;
insert into m143_teacher_private.accounts(login,teacher_id,password_hash,enabled) values
 ('m143-teacher','10000000-0000-4000-8000-000000000143','scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86),true);
insert into m143_teacher_private.accounts(login,teacher_id,password_hash,enabled) select 'm143-other',id,'scrypt-v1:16384:8:1:'||repeat('C',22)||':'||repeat('D',86),true from public.teachers where code='m143-new-teacher';
insert into m143_teacher_private.assignments(teacher_id,student_id,subject_id,report_month,enabled)
select '10000000-0000-4000-8000-000000000143',s.id,'30000000-0000-4000-8000-000000001433',m.month,true
from public.students s cross join (values ('2027-05-01'::date),('2027-06-01'::date)) m(month) where s.id in ('20000000-0000-4000-8000-000000000143','20000000-0000-4000-8000-000000001433');
set local role service_role;
do $closed$
declare d text:=repeat('a',64);h text:='scrypt-v1:16384:8:1:'||repeat('A',22)||':'||repeat('B',86);
 j jsonb:='{"sessionKey":"m143-teacher-own","tanggal":"2027-05-03","materiPelajaran":"Synthetic teacher lesson","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","catatanAkademis":"Note","catatanSikap":"Good","nilai":"90"}]}';
begin
 if public.m143_teacher_session('lookup','m143-teacher',null,null)->>'passwordHash' is distinct from h or public.m143_teacher_session('issue','m143-teacher','bad',d) is not null then raise exception 'M143D2_LOGIN';end if;
 if public.m143_teacher_session('issue','m143-teacher',h,d)->>'issued' is distinct from 'true' then raise exception 'M143D2_ISSUE';end if;
 if public.m143_teacher_read(d,'bootstrap',null,null,null,null)#>>'{teacher,id}' is distinct from '10000000-0000-4000-8000-000000000143' then raise exception 'M143D2_BOOTSTRAP';end if;
 if public.m143_teacher_session('issue','m143-other','scrypt-v1:16384:8:1:'||repeat('C',22)||':'||repeat('D',86),repeat('b',64))->>'issued' is distinct from 'true' then raise exception 'M143D2_OTHER_ISSUE';end if;
 begin
  perform public.m143_teacher_write(d,'create',j,0,'m143d2-blocked','30000000-0000-4000-8000-000000001433');
  raise exception 'M143D2_BARRIER_OPEN';
 exception when sqlstate '55000' then null;end;
end;$closed$;
reset role;
update m136_maintenance_private.source_write_control set writes_open=true where source='journal';
set local role service_role;
do $test$
declare d text:=repeat('a',64);other text:=repeat('b',64);sub uuid:='30000000-0000-4000-8000-000000001433';s uuid:='20000000-0000-4000-8000-000000000143';s2 uuid:='20000000-0000-4000-8000-000000001433';jid uuid;v jsonb;
 j jsonb:='{"sessionKey":"m143-teacher-own","tanggal":"2027-05-03","materiPelajaran":"Synthetic teacher lesson","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","catatanAkademis":"Note","catatanSikap":"Good","nilai":"90"},{"id":"M143-C2","kategori":"SMA","status":"Izin","keterangan":"Absent"}]}';
 r jsonb;
begin
 if jsonb_array_length(public.m143_teacher_read(d,'subjects','2027-05-01',null,null,null)->'rows')<>1 or jsonb_array_length(public.m143_teacher_read(d,'roster','2027-05-01',sub,null,null)->'rows')<>2 or jsonb_array_length(public.m143_teacher_read(other,'roster','2027-05-01',sub,null,null)->'rows')<>0 then raise exception 'M143D2_ROSTER';end if;
 if public.m143_teacher_write(d,'create',j||'{"kakakPengajar":"Someone Else"}',0,'m143d2-forged',sub)->>'code' is distinct from 'INVALID_INPUT' then raise exception 'M143D2_FORGED_ID';end if;
 if public.m143_teacher_write(other,'create',j,0,'m143d2-denied',sub)->>'code' is distinct from 'TEACHER_SCOPE_DENIED' then raise exception 'M143D2_SCOPE';end if;
 if public.m143_teacher_write(d,'create',j||'{"tanggal":"2027-07-03"}',0,'m143d2-month-denied',sub)->>'code' is distinct from 'TEACHER_SCOPE_DENIED' then raise exception 'M143D2_MONTH_SCOPE';end if;
 v:=public.m143_teacher_write(d,'create',j,0,'m143d2-create',sub);
 if v->>'success' is distinct from 'true' or v->>'teacherId' is distinct from '10000000-0000-4000-8000-000000000143' or v->>'revision' is distinct from '0' then raise exception 'M143D2_CREATE %',v;end if;jid:=(v->>'journalId')::uuid;
 if jsonb_array_length(public.m143_teacher_read(d,'detail',null,null,jid,null)#>'{journal,students}')<>2 or public.m143_teacher_read(other,'detail',null,null,jid,null) is not null then raise exception 'M143D2_DETAIL';end if;
 if jsonb_array_length(public.m143_teacher_read(other,'history','2027-05-01',null,null,null)->'rows')<>0 then raise exception 'M143D2_HISTORY_SCOPE';end if;
 r:=j||jsonb_build_object('originalSessionKey','m143-teacher-own','sessionKey','m143-teacher-next','tanggal','2027-06-01','siswa',jsonb_build_array(j->'siswa'->0));
 if public.m143_teacher_write(other,'replace',r,0,'m143d2-other-replace',sub)->>'code' is distinct from 'TEACHER_SCOPE_DENIED' then raise exception 'M143D2_OWNERSHIP';end if;
 if public.m143_teacher_write(d,'replace',r,1,'m143d2-stale',sub)->>'code' is distinct from 'VERSION_CONFLICT' then raise exception 'M143D2_CAS';end if;
 begin
  perform public.m143_teacher_write(d,'replace',r,0,'m143d2-create',sub);
  raise exception 'M143D2_AUDIT_DUP_NOT_REJECTED';
 exception when unique_violation then null;end;
 if public.m143_teacher_read(d,'detail',null,null,jid,null)#>>'{journal,sessionKey}' is distinct from 'm143-teacher-own' then raise exception 'M143D2_ROLLBACK';end if;
 v:=public.m143_teacher_write(d,'replace',r,0,'m143d2-replace',sub);
 if v->>'revision' is distinct from '1' or not(v->'affectedStudents' @> jsonb_build_array(s2)) or v->>'oldMonth' is distinct from '2027-05-01' or v->>'newMonth' is distinct from '2027-06-01' then raise exception 'M143D2_REPLACE %',v;end if;
 if jsonb_array_length(public.m143_teacher_read(d,'detail',null,null,jid,null)#>'{journal,students}')<>1 then raise exception 'M143D2_REPLACE_DETAIL';end if;
end;$test$;
reset role;
update m143_teacher_private.assignments set enabled=false where teacher_id='10000000-0000-4000-8000-000000000143' and student_id='20000000-0000-4000-8000-000000000143' and report_month='2027-06-01';
set local role service_role;
do $revoke$
declare d text:=repeat('a',64);jid uuid;
begin
 select (public.m143_teacher_read(d,'history','2027-06-01',null,null,null)#>>'{rows,0,id}')::uuid into jid;
 if jid is null or public.m143_teacher_read(d,'detail',null,null,jid,null) is not null then raise exception 'M143D2_REVOKED_ASSIGNMENT';end if;
end;$revoke$;
reset role;
update m143_teacher_private.accounts set enabled=false where login='m143-teacher';
set local role service_role;
do $revoked$
begin
 if public.m143_teacher_read(repeat('a',64),'bootstrap',null,null,null,null) is not null or public.m143_teacher_read(repeat('e',64),'bootstrap',null,null,null,null) is not null or public.m143_teacher_session('lookup','m143-teacher',null,null) is not null then raise exception 'M143D2_REPLAY';end if;
end;$revoked$;
reset role;
update m136_maintenance_private.source_write_control set writes_open=false where source='journal';
do $check$
begin
 if (select count(*) from public.m143_teacher_journal_audits)<>2 or (select revision from public.m059_student_write_gates where student_id='20000000-0000-4000-8000-000000001433')<>4 then raise exception 'M143D2_AUDIT_GATE';end if;
end;$check$;
commit;
\echo M-143D2A runtime PASS: own journal, exact assignment, old/new scope, CAS, audit rollback, revocation, barrier
