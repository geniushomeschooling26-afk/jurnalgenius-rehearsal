-- Synthetic test only, after A and B runtime. No test schema changes.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001433','oidc:'||repeat('f',64),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values
 ('47000000-0000-4000-8000-000000001433','20000000-0000-4000-8000-000000000143','manage'),
 ('47000000-0000-4000-8000-000000001433','20000000-0000-4000-8000-000000001433','manage');
set local role service_role;
do $closed$
declare d text:=repeat('f',64);actor uuid:='47000000-0000-4000-8000-000000001433';s uuid:='20000000-0000-4000-8000-000000000143';
 p jsonb:='{"nis":"143","className":"X","birthPlace":"","birthDate":null,"program":"","guardianName":"","guardianPhone":"","guardianAddress":"","registeredOn":null}';
 j jsonb:='{"sessionKey":"m143c-session","kakakPengajar":"Renamed Historical Teacher","mataPelajaran":"M143 Historical Subject","tanggal":"2027-03-01","materiPelajaran":"History","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","catatanAkademis":"Note","catatanSikap":"Good","nilai":"90"}]}';
begin
 if not public.m138_issue_staff_session(d,actor,'oidc:'||repeat('f',64),'academic_admin') then raise exception 'M143C_STAFF_ISSUE';end if;
 begin
  perform public.m101_guarded_academic_write(d,s,'profile',null,0,p,'m143c-blocked-profile');
  raise exception 'M143C_ACADEMIC_OPEN';
 exception when sqlstate '55000' then null;end;
 begin
  perform public.m104_guarded_journal_write(d,'create',j,0,'m143c-blocked-journal');
  raise exception 'M143C_JOURNAL_OPEN';
 exception when sqlstate '55000' then null;end;
end;$closed$;
reset role;
update m136_maintenance_private.source_write_control set writes_open=true;
set local role service_role;
do $test$
declare d text:=repeat('f',64);s uuid:='20000000-0000-4000-8000-000000000143';s2 uuid:='20000000-0000-4000-8000-000000001433';s3 uuid:='20000000-0000-4000-8000-000000001434';
 p jsonb:='{"nis":"143","className":"X","birthPlace":"","birthDate":null,"program":"","guardianName":"","guardianPhone":"","guardianAddress":"","registeredOn":null}';
 g jsonb:='{"kerajinan":"A","kesopanan":"B","kedisiplinan":"A","tanggungJawab":"B","toleransi":"A","komunikasi":"B"}';
 j jsonb:='{"sessionKey":"m143c-session","kakakPengajar":"Renamed Historical Teacher","mataPelajaran":"M143 Historical Subject","tanggal":"2027-03-01","materiPelajaran":"History","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","catatanAkademis":"Note","catatanSikap":"Good","nilai":"90"},{"id":"M143-C2","kategori":"SMA","status":"Izin","keterangan":"Absent"}]}';
 v jsonb; jid uuid; gate bigint;
begin
 v:=public.m101_guarded_academic_write(d,s,'profile',null,0,p,'m143c-profile');
 if v->>'version' is distinct from '1' or v#>>'{record,nis}' is distinct from '143' then raise exception 'M143C_PROFILE %',v;end if;gate:=(v->>'gateRevision')::bigint;
 if public.m101_guarded_academic_write(d,s,'profile',null,0,p,'m143c-stale-profile')->>'code' is distinct from 'VERSION_CONFLICT' then raise exception 'M143C_PROFILE_STALE';end if;
 if public.m101_guarded_academic_write(d,s3,'profile',null,0,p,'m143c-denied-profile')->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143C_PROFILE_SCOPE';end if;
 begin
  perform public.m101_guarded_academic_write(d,s,'profile',null,1,p,'m143c-profile');
  raise exception 'M143C_PROFILE_AUDIT_NOT_REJECTED';
 exception when unique_violation then null;end;
 if public.m143_academic_read(d,s,'profile',null)#>>'{record,version}' is distinct from '1' then raise exception 'M143C_PROFILE_ROLLBACK';end if;
 v:=public.m101_guarded_academic_write(d,s,'attitudes','2027-03-01',0,g,'m143c-attitudes');
 if v->>'version' is distinct from '1' or (v->>'gateRevision')::bigint<>gate+1 then raise exception 'M143C_ATTITUDES %',v;end if;
 if public.m101_guarded_academic_write(d,s,'attitudes','2027-03-01',1,g||'{"komunikasi":"E"}','m143c-bad-grade')->>'code' is distinct from 'INVALID_GRADE' then raise exception 'M143C_BAD_GRADE';end if;
 v:=public.m104_guarded_journal_write(d,'create',j,0,'m143c-create-journal');
 if v->>'success' is distinct from 'true' or jsonb_array_length(v->'affectedStudents')<>2 then raise exception 'M143C_JOURNAL_CREATE %',v;end if;jid:=(v->>'journalId')::uuid;
 if jsonb_array_length(public.m143_student_recap(d,s,'2027-03-01',null,null,null)->'rows')<>1 or jsonb_array_length(public.m143_student_recap(d,s2,'2027-03-01',null,null,null)->'rows')<>1 then raise exception 'M143C_MEMBERS';end if;
 j:=j||jsonb_build_object('originalSessionKey','m143c-session','sessionKey','m143c-next','tanggal','2027-04-01','siswa',jsonb_build_array(j->'siswa'->0));
 if public.m104_guarded_journal_write(d,'replace',j,1,'m143c-stale-journal')->>'code' is distinct from 'VERSION_CONFLICT' then raise exception 'M143C_JOURNAL_STALE';end if;
 begin
  perform public.m104_guarded_journal_write(d,'replace',j,0,'m143c-create-journal');
  raise exception 'M143C_JOURNAL_AUDIT_NOT_REJECTED';
 exception when unique_violation then null;end;
 if public.m143_student_recap(d,s,'2027-03-01',null,null,null)#>>'{rows,0,journalId}' is distinct from jid::text or public.m143_student_recap(d,s,'2027-03-01',null,null,null)#>>'{rows,0,revision}' is distinct from '0' or jsonb_array_length(public.m143_student_recap(d,s2,'2027-03-01',null,null,null)->'rows')<>1 then raise exception 'M143C_JOURNAL_ROLLBACK';end if;
 v:=public.m104_guarded_journal_write(d,'replace',j,0,'m143c-replace-journal');
 if v->>'revision' is distinct from '1' or v->>'oldMonth' is distinct from '2027-03-01' or v->>'newMonth' is distinct from '2027-04-01' or not (v->'affectedStudents' @> jsonb_build_array(s2)) then raise exception 'M143C_JOURNAL_REPLACE %',v;end if;
 if jsonb_array_length(public.m143_student_recap(d,s,'2027-04-01',null,null,null)->'rows')<>1 or jsonb_array_length(public.m143_student_recap(d,s2,'2027-04-01',null,null,null)->'rows')<>0 then raise exception 'M143C_JOURNAL_REPLACE_MEMBERS';end if;
 j:=j||jsonb_build_object('originalSessionKey','m143c-next','sessionKey','m143c-denied','siswa',jsonb_build_array(jsonb_build_object('id','M143-C3','kategori','SMA','status','Izin')));
 if public.m104_guarded_journal_write(d,'replace',j,1,'m143c-denied-journal')->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143C_JOURNAL_SCOPE';end if;
 if not public.m138_revoke_staff_session(d) then raise exception 'M143C_REVOKE';end if;
 if public.m101_guarded_academic_write(d,s,'profile',null,1,p,'m143c-replay')->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143C_REPLAY';end if;
end;$test$;
reset role;
update m136_maintenance_private.source_write_control set writes_open=false;
do $check$
begin
 if (select count(*) from public.m101_academic_write_audits)<>2 or (select count(*) from public.m104_journal_write_audits)<>2 or (select count(*) from public.journal_audit_logs)<>2 then raise exception 'M143C_AUDIT_COUNTS';end if;
 if (select revision from public.m059_student_write_gates where student_id='20000000-0000-4000-8000-000000001433')<>2 then raise exception 'M143C_REMOVED_STUDENT_GATE';end if;
 if (select count(*) from public.student_report_draft_archives)<>1 then raise exception 'M143C_ARCHIVE_CHANGED';end if;
end;$check$;
commit;
\echo M-143C1 runtime PASS: academic CAS, journal old/new membership union, source audits, scope denial and rollback
