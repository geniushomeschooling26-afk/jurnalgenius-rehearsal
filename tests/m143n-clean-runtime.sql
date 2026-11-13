-- Synthetic disposable transaction. Verify both writers' existing receipts and exact worker lifecycle.
begin;
do $check$
declare expected bigint;
begin
 select count(*) into expected from (select journal_id,revision_after from public.m104_journal_write_audits union all select journal_id,revision_after from public.m143_teacher_journal_audits) q;
 if expected=0 or (select count(*) from m143_sheet_private.outbox)<>expected then raise exception 'M143N_ATOMIC_AUDIT_COUNT';end if;
 if exists(select journal_id,revision_after from public.m104_journal_write_audits union all select journal_id,revision_after from public.m143_teacher_journal_audits except select journal_id,source_revision from m143_sheet_private.outbox) then raise exception 'M143N_MISSING_JOB';end if;
 if exists(select 1 from m143_sheet_private.outbox where digest<>encode(sha256(convert_to(payload_text,'UTF8')),'hex') or payload_text::jsonb->>'journalId'<>journal_id::text or (payload_text::jsonb->>'revision')::int<>source_revision or state not in ('pending','leased','retry','delivered')) then raise exception 'M143N_BAD_PAYLOAD';end if;
end;$check$;
insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('47000000-0000-4000-8000-000000001445','oidc:'||encode(sha256(convert_to('m143n-staff','UTF8')),'hex'),'academic_admin',true);
insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values('47000000-0000-4000-8000-000000001445','20000000-0000-4000-8000-000000000143','manage'),('47000000-0000-4000-8000-000000001445','20000000-0000-4000-8000-000000001433','manage');
insert into m143_sheet_private.workers(id,digest,enabled,expires_at) values
 ('48000000-0000-4000-8000-000000001445',encode(sha256(convert_to('m143n-worker-a','UTF8')),'hex'),true,clock_timestamp()+interval '1 hour'),
 ('48000000-0000-4000-8000-000000001446',encode(sha256(convert_to('m143n-worker-b','UTF8')),'hex'),true,clock_timestamp()+interval '1 hour');
update m136_maintenance_private.source_write_control set writes_open=true where source='journal';
do $proof$
declare sd text:=encode(sha256(convert_to('m143n-staff-session','UTF8')),'hex');wa text:=encode(sha256(convert_to('m143n-worker-a','UTF8')),'hex');wb text:=encode(sha256(convert_to('m143n-worker-b','UTF8')),'hex');bad text:=repeat('0',64);
 a uuid:='47000000-0000-4000-8000-000000001445';s uuid:='20000000-0000-4000-8000-000000000143';m date:='2028-06-01';
 p jsonb:='{"sessionKey":"m143n-outbox","kakakPengajar":"Renamed Historical Teacher","mataPelajaran":"M143 Historical Subject","tanggal":"2028-06-05","materiPelajaran":"Original projection","siswa":[{"id":"M143-S","kategori":"SMA","status":"Hadir","nilai":"90","catatanAkademis":"Note","catatanSikap":"Good"},{"id":"M143-C2","kategori":"SMA","status":"Izin","keterangan":"Absent"}]}';
 v jsonb;jid uuid;oldjob jsonb;job jsonb;retryjob jsonb;lease uuid;jobid uuid;hash text;raw text;gate bigint;source_before text;archive_before text;
begin
 execute 'set local role service_role';
 if current_user<>'service_role' then raise exception 'M143N_ROLE';end if;
 if not public.m138_issue_staff_session(sd,a,'oidc:'||encode(sha256(convert_to('m143n-staff','UTF8')),'hex'),'academic_admin') then raise exception 'M143N_SESSION';end if;
 v:=public.m104_guarded_journal_write(sd,'create',p,0,'m143n-create');if v->>'success' is distinct from 'true' then raise exception 'M143N_CREATE %',v;end if;jid:=(v->>'journalId')::uuid;
 if public.m143_sheet_worker(wa,'claim',jid,null,null,null,null,null,null)->>'code' is distinct from 'SHEET_WORKER_DENIED' then raise exception 'M143N_DEFAULT_OPEN';end if;
 execute 'reset role';
 if (select count(*) from m143_sheet_private.outbox where journal_id=jid and source_revision=0 and state='pending')<>1 then raise exception 'M143N_NO_ENQUEUE_WHILE_CLOSED';end if;
 update m143_sheet_private.control set enabled=true where singleton;
 execute 'set local role service_role';
 if public.m143_sheet_worker(bad,'claim',jid,null,null,null,null,null,null)->>'code' is distinct from 'SHEET_WORKER_DENIED' then raise exception 'M143N_UNKNOWN_WORKER';end if;
 oldjob:=public.m143_sheet_worker(wa,'claim',jid,null,null,null,null,null,null)->'job';
 if oldjob->>'revision' is distinct from '0' or oldjob->>'attempt' is distinct from '1' or jsonb_array_length((oldjob->>'payload')::jsonb->'students')<>2 then raise exception 'M143N_FIRST_CLAIM %',oldjob;end if;
 if public.m143_sheet_worker(wb,'claim',jid,null,null,null,null,null,null)->'job' is distinct from 'null'::jsonb then raise exception 'M143N_DOUBLE_CLAIM';end if;
 p:=p||jsonb_build_object('originalSessionKey','m143n-outbox','sessionKey','m143n-outbox-new','materiPelajaran','New projection','siswa',jsonb_build_array(p->'siswa'->0));
 -- Duplicate audit request must roll back source revision, member replacement and enqueue.
 begin
  perform public.m104_guarded_journal_write(sd,'replace',p,0,'m143n-create');
  raise exception 'M143N_EXPECTED_AUDIT_CONFLICT';
 exception when unique_violation then null;end;
 execute 'reset role';
 if (select count(*) from m143_sheet_private.outbox where journal_id=jid)<>1 or (select sheet_sync_revision from public.journals where id=jid)<>0 or (select count(*) from public.journal_students where journal_id=jid)<>2 then raise exception 'M143N_ROLLBACK';end if;
 execute 'set local role service_role';
 v:=public.m104_guarded_journal_write(sd,'replace',p,0,'m143n-replace');if v->>'revision' is distinct from '1' then raise exception 'M143N_REPLACE %',v;end if;
 if public.m143_sheet_worker(wa,'ack',jid,(oldjob->>'id')::uuid,(oldjob->>'lease')::uuid,0,oldjob->>'digest',(oldjob->>'id')::uuid,null)->>'code' is distinct from 'SHEET_SUPERSEDED' then raise exception 'M143N_STALE_ACK';end if;
 job:=public.m143_sheet_worker(wb,'claim',jid,null,null,null,null,null,null)->'job';
 jobid:=(job->>'id')::uuid;lease:=(job->>'lease')::uuid;hash:=job->>'digest';raw:=job->>'payload';
 if job->>'revision' is distinct from '1' or raw::jsonb->>'material' is distinct from 'New projection' or jsonb_array_length(raw::jsonb->'students')<>1 or hash<>encode(sha256(convert_to(raw,'UTF8')),'hex') then raise exception 'M143N_NEW_JOB %',job;end if;
 if public.m143_sheet_worker(wa,'ack',jid,jobid,lease,1,hash,jobid,null)->>'code' is distinct from 'SHEET_LEASE_DENIED' then raise exception 'M143N_WRONG_WORKER';end if;
 if public.m143_sheet_worker(wb,'ack',jid,jobid,lease,1,bad,jobid,null)->>'code' is distinct from 'SHEET_LEASE_DENIED' then raise exception 'M143N_WRONG_DIGEST';end if;
 if public.m143_sheet_worker(wb,'ack',jid,jobid,lease,1,hash,gen_random_uuid(),null)->>'code' is distinct from 'INVALID_INPUT' then raise exception 'M143N_WRONG_RECEIPT';end if;
 execute 'reset role';
 select revision into gate from public.m059_student_write_gates where student_id=s;
 select to_jsonb(j)::text into source_before from public.journals j where id=jid;
 select md5(string_agg(to_jsonb(x)::text,'|' order by x.id)) into archive_before from public.student_report_draft_archives x;
 -- Simulate clock expiry via disposable operator; no sleep/test hooks in pack.
 update m143_sheet_private.outbox set lease_until=clock_timestamp()-interval '1 second' where id=jobid;
 execute 'set local role service_role';
 if public.m143_sheet_worker(wb,'ack',jid,jobid,lease,1,hash,jobid,null)->>'code' is distinct from 'SHEET_LEASE_DENIED' then raise exception 'M143N_EXPIRED_ACK';end if;
 retryjob:=public.m143_sheet_worker(wa,'claim',jid,null,null,null,null,null,null)->'job';
 if retryjob->>'id' is distinct from jobid::text or retryjob->>'lease'=lease::text or retryjob->>'attempt' is distinct from '2' or retryjob->>'payload' is distinct from raw or retryjob->>'digest' is distinct from hash then raise exception 'M143N_RECLAIM';end if;
 lease:=(retryjob->>'lease')::uuid;
 v:=public.m143_sheet_worker(wa,'fail',jid,jobid,lease,1,hash,null,'TRANSPORT_UNKNOWN');
 if v->>'state' is distinct from 'retry' then raise exception 'M143N_FAIL';end if;
 if public.m143_sheet_worker(wa,'claim',jid,null,null,null,null,null,null)->'job' is distinct from 'null'::jsonb then raise exception 'M143N_BACKOFF';end if;
 execute 'reset role';
 update m143_sheet_private.outbox set next_attempt_at=clock_timestamp()-interval '1 second' where id=jobid;
 execute 'set local role service_role';
 retryjob:=public.m143_sheet_worker(wb,'claim',jid,null,null,null,null,null,null)->'job';
 if retryjob->>'attempt' is distinct from '3' or retryjob->>'payload' is distinct from raw then raise exception 'M143N_RETRY';end if;
 lease:=(retryjob->>'lease')::uuid;
 v:=public.m143_sheet_worker(wb,'ack',jid,jobid,lease,1,hash,jobid,null);
 if v->>'state' is distinct from 'delivered' then raise exception 'M143N_ACK';end if;
 if public.m143_sheet_worker(wb,'ack',jid,jobid,lease,1,hash,jobid,null)->>'code' is distinct from 'SHEET_LEASE_DENIED' then raise exception 'M143N_DUP_ACK';end if;
 if public.m143_sheet_worker(wa,'claim',jid,null,null,null,null,null,null)->'job' is distinct from 'null'::jsonb then raise exception 'M143N_DELIVERED_RECLAIM';end if;
 execute 'reset role';
 update m143_sheet_private.workers set enabled=false where digest=wa;
 execute 'set local role service_role';
 if public.m143_sheet_worker(wa,'claim',null,null,null,null,null,null,null)->>'code' is distinct from 'SHEET_WORKER_DENIED' then raise exception 'M143N_REVOKED';end if;
 execute 'reset role';
 if (select revision from public.m059_student_write_gates where student_id=s)<>gate or (select to_jsonb(j)::text from public.journals j where id=jid) is distinct from source_before or (select md5(string_agg(to_jsonb(x)::text,'|' order by x.id)) from public.student_report_draft_archives x) is distinct from archive_before then raise exception 'M143N_WORKER_SOURCE_MUTATION';end if;
 if (select count(*) from m143_sheet_private.outbox where journal_id=jid)<>2 or (select payload_text from m143_sheet_private.outbox where journal_id=jid and source_revision=0) is distinct from oldjob->>'payload' or not exists(select 1 from m143_sheet_private.outbox where id=jobid and state='delivered' and receipt=id and attempts=3) then raise exception 'M143N_FINAL_STATE';end if;
end;$proof$;
rollback;
\echo M-143E3B1 runtime PASS: both writers enqueue, rollback, closed control, immutable retry, lease expiry, stale/wrong/duplicate ACK, worker revocation and unchanged source/archives
