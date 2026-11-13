-- Rehearsal-only actual page boundary and stale revision proof, all synthetic writes rolled back.
begin;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001443','oidc:'||encode(sha256(convert_to('m143m-operator','UTF8')),'hex'),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000001443','20000000-0000-4000-8000-000000000143','manage');
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001444','oidc:'||encode(sha256(convert_to('m143m-writer','UTF8')),'hex'),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000001444','20000000-0000-4000-8000-000000000143','manage'),('47000000-0000-4000-8000-000000001444','20000000-0000-4000-8000-000000001433','manage');
update m136_maintenance_private.source_write_control set writes_open=true where source='journal';
set local role service_role;
do $proof$
declare d text:=encode(sha256(convert_to('m143m-session','UTF8')),'hex');a uuid:='47000000-0000-4000-8000-000000001443';s uuid:='20000000-0000-4000-8000-000000000143';s2 uuid:='20000000-0000-4000-8000-000000001433';m date:='2028-03-01';
 j jsonb:='{"kakakPengajar":"Renamed Historical Teacher","mataPelajaran":"M143 Historical Subject","tanggal":"2028-03-01","materiPelajaran":"E3 scoped recap","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","catatanAkademis":"Note","catatanSikap":"Good","nilai":"90"}]}';
 v jsonb;p1 jsonb;p2 jsonb;c uuid;g bigint;e bigint;i integer;wd text:=encode(sha256(convert_to('m143m-writer-session','UTF8')),'hex');
begin
 if not public.m138_issue_staff_session(d,a,'oidc:'||encode(sha256(convert_to('m143m-operator','UTF8')),'hex'),'academic_admin') then raise exception 'M143M_ISSUE';end if;
 for i in 1..51 loop
  v:=public.m104_guarded_journal_write(d,'create',j||jsonb_build_object('sessionKey','m143m-page-'||i),0,'m143m-page-'||i);
  if v->>'success' is distinct from 'true' then raise exception 'M143M_CREATE %',v;end if;
 end loop;
 p1:=public.m143_student_recap(d,s,m,null,null,null);
 if p1->>'success' is distinct from 'true' or jsonb_array_length(p1->'rows')<>50 or p1->>'hasMore' is distinct from 'true' then raise exception 'M143M_FIRST %',p1;end if;
 c:=(p1->>'nextCursor')::uuid;g:=(p1->>'gateRevision')::bigint;e:=(p1->>'masterEpoch')::bigint;
 p2:=public.m143_student_recap(d,s,m,c,g,e);
 if jsonb_array_length(p2->'rows')<>1 or p2->>'hasMore' is distinct from 'false' or p2->'nextCursor'<>'null'::jsonb or p2#>>'{rows,0,academicNote}' is distinct from 'Note' then raise exception 'M143M_SECOND %',p2;end if;
 if exists(select 1 from jsonb_array_elements(p1->'rows') x where x->>'journalId'=p2#>>'{rows,0,journalId}') then raise exception 'M143M_DUPLICATE';end if;
 if public.m143_student_recap(d,s2,m,null,null,null)->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143M_SCOPE';end if;
 if jsonb_array_length(public.m143_student_recap(d,s,'2028-04-01',null,null,null)->'rows')<>0 then raise exception 'M143M_MONTH';end if;
 v:=public.m104_guarded_journal_write(d,'create',j||jsonb_build_object('sessionKey','m143m-page-52'),0,'m143m-page-52');
 if v->>'success' is distinct from 'true' or public.m143_student_recap(d,s,m,c,g,e)->>'code' is distinct from 'RECAP_CHANGED' then raise exception 'M143M_STALE';end if;
 -- Actual shared journal with another student's unique note. Reader has only first scope.
 if not public.m138_issue_staff_session(wd,'47000000-0000-4000-8000-000000001444','oidc:'||encode(sha256(convert_to('m143m-writer','UTF8')),'hex'),'academic_admin') then raise exception 'M143M_WRITER_ISSUE';end if;
 v:=public.m104_guarded_journal_write(wd,'create',j||jsonb_build_object('sessionKey','m143m-shared-journal','tanggal','2028-05-01','siswa',(j->'siswa')||jsonb_build_array(jsonb_build_object('id','M143-C2','kategori','SMA','status','Hadir','nilai','82','catatanAkademis','Other member confidential marker','catatanSikap','Other private note'))),0,'m143m-shared-journal');
 if v->>'success' is distinct from 'true' or jsonb_array_length(v->'affectedStudents')<>2 then raise exception 'M143M_SHARED_CREATE %',v;end if;
 p1:=public.m143_student_recap(d,s,'2028-05-01',null,null,null);
 if jsonb_array_length(p1->'rows')<>1 or p1#>>'{rows,0,academicNote}' is distinct from 'Note' or p1::text like '%Other member confidential marker%' or p1::text like '%Other private note%' or p1::text like '%M143-C2%' then raise exception 'M143M_MEMBER_LEAK';end if;
 if public.m143_student_recap(d,s2,'2028-05-01',null,null,null)->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143M_SHARED_SCOPE';end if;
 if not public.m138_revoke_staff_session(wd) then raise exception 'M143M_WRITER_REVOKE';end if;
 if not public.m138_revoke_staff_session(d) or public.m143_student_recap(d,s,m,null,null,null)->>'code' is distinct from 'STAFF_SCOPE_DENIED' then raise exception 'M143M_REVOKE';end if;
end;$proof$;
reset role;
rollback;
\echo M-143E3A runtime PASS: 51 rows, keyset 50+1, exact student/month, stale gate, shared journal member isolation and revoked session
