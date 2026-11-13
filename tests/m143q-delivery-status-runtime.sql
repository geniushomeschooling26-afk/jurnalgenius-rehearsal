-- Synthetic disposable fixture only. All fault injection and sessions roll back.
begin;
do $check$
declare j uuid; actor uuid; other uuid; d text:=repeat('7',64); od text:=repeat('8',64); rev integer; x jsonb; before text; worker uuid;
begin
 select id,teacher_id,sheet_sync_revision,to_jsonb(q)::text into strict j,actor,rev,before from public.journals q where session_key='m143-http-teacher-next';
 if rev<>1 then raise exception 'M143Q_SOURCE';end if;
 select teacher_id into strict other from m143_teacher_private.accounts where login='m143-other';
 if other=actor then raise exception 'M143Q_FIXTURE';end if;
 insert into m143_teacher_private.sessions(digest,teacher_id,auth_epoch,expires_at) select d,id,m140_counselor_epoch,clock_timestamp()+interval '1 hour' from public.teachers where id=actor and is_active;
 insert into m143_teacher_private.sessions(digest,teacher_id,auth_epoch,expires_at) select od,id,m140_counselor_epoch,clock_timestamp()+interval '1 hour' from public.teachers where id=other and is_active;
 if public.m143_teacher_read(od,'bootstrap',null,null,null,null) is null or public.m143_teacher_delivery_status(od,j) is not null or public.m143_teacher_delivery_status(d,gen_random_uuid()) is not null then raise exception 'M143Q_SCOPE';end if;
 x:=public.m143_teacher_delivery_status(d,j);
 if x is distinct from jsonb_build_object('success',true,'journalId',j,'sourceRevision',1,'latestAcknowledgedRevision',null,'state','pending') then raise exception 'M143Q_PENDING %',x;end if;
 update m143_sheet_private.outbox set state='delivered',receipt=id,delivered_at=clock_timestamp() where journal_id=j and source_revision=0;
 x:=public.m143_teacher_delivery_status(d,j);
 if x->>'state' is distinct from 'pending' or x->>'latestAcknowledgedRevision' is distinct from '0' then raise exception 'M143Q_STALE %',x;end if;
 update m143_sheet_private.outbox set state='retry',last_error='TRANSPORT_UNKNOWN' where journal_id=j and source_revision=1;
 if public.m143_teacher_delivery_status(d,j)->>'state' is distinct from 'retry' then raise exception 'M143Q_RETRY';end if;
 select id into worker from m143_sheet_private.workers order by id limit 1;
 if worker is null then raise exception 'M143Q_NO_WORKER';end if;
 update m143_sheet_private.outbox set state='leased',lease_token=gen_random_uuid(),lease_worker=worker,lease_until=clock_timestamp()+interval '1 minute' where journal_id=j and source_revision=1;
 if public.m143_teacher_delivery_status(d,j)->>'state' is distinct from 'leased' then raise exception 'M143Q_LEASE';end if;
 update m143_sheet_private.outbox set lease_until=clock_timestamp()-interval '1 second' where journal_id=j and source_revision=1;
 if public.m143_teacher_delivery_status(d,j)->>'state' is distinct from 'lease_expired' then raise exception 'M143Q_EXPIRED_LEASE';end if;
 update m143_sheet_private.outbox set state='delivered',receipt=id,delivered_at=clock_timestamp(),lease_token=null,lease_worker=null,lease_until=null,last_error=null where journal_id=j and source_revision=1;
 x:=public.m143_teacher_delivery_status(d,j);
 if x->>'state' is distinct from 'acknowledged' or x->>'latestAcknowledgedRevision' is distinct from '1' then raise exception 'M143Q_ACK %',x;end if;
 delete from m143_sheet_private.outbox where journal_id=j and source_revision=1;
 x:=public.m143_teacher_delivery_status(d,j);
 if x->>'state' is distinct from 'missing' or x->>'latestAcknowledgedRevision' is distinct from '0' then raise exception 'M143Q_MISSING %',x;end if;
 update m143_teacher_private.sessions set revoked_at=clock_timestamp() where digest=d;
 if public.m143_teacher_delivery_status(d,j) is not null then raise exception 'M143Q_REVOKE';end if;
 update m143_teacher_private.sessions set revoked_at=null,expires_at=clock_timestamp()-interval '1 second' where digest=d;
 if public.m143_teacher_delivery_status(d,j) is not null then raise exception 'M143Q_EXPIRE';end if;
 if (select to_jsonb(q)::text from public.journals q where id=j) is distinct from before then raise exception 'M143Q_SOURCE_CHANGED';end if;
end;$check$;
rollback;
\echo M-143E3C2 runtime PASS: own source revision, all six states, stale ACK, cross-teacher and revoked/expired denial
