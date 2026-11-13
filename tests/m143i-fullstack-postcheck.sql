-- Observer-only verification of actual browser writes. No fixture inserts or mutation.
begin read only;
do $check$
declare s uuid:='20000000-0000-4000-8000-000000000143'; t uuid:='10000000-0000-4000-8000-000000000143'; staff uuid:='47000000-0000-4000-8000-000000001439'; m date:='2027-09-01'; j uuid; a uuid; c uuid;
begin
 select id into strict j from public.journals where teacher_id=t and journal_date='2027-09-06' and material='M143D4 integrated IPS lesson updated' and sheet_sync_revision=1;
 select id into strict c from public.counselor_reports where student_id=s and counselor_teacher_id=t and report_month=m and status='submitted' and behavior_description='M143D4 counselor submitted note' and follow_up_plan='M143D4 counselor follow-up' and version=2;
 select id into strict a from public.student_report_draft_archives where student_id=s and report_month=m and status='draft' and digest_scheme='pg-jsonb-v1' and snapshot_data#>>'{activities,0,material}'='M143D4 integrated IPS lesson' and (snapshot_data#>>'{activities,0,score}')::numeric=91 and snapshot_data#>>'{counselor,id}'=c::text and snapshot_data#>>'{counselor,status}'='submitted' and snapshot_data#>>'{profile,guardianName}'='M143D4 Synthetic Guardian' and snapshot_data#>>'{attitudes,kerajinan}'='A' and snapshot_data->'finalized'='false'::jsonb and snapshot_data->'issuable'='false'::jsonb and snapshot_hash=encode(sha256(convert_to(snapshot_data::text,'UTF8')),'hex');
 if (select count(*) from public.m143_teacher_journal_audits where journal_id=j and actor_teacher_id=t and new_month=m and affected_students=array[s])<>2 then raise exception 'M143D4_TEACHER_AUDIT';end if;
 if (select count(*) from public.m140_counselor_write_audits where report_id=c and actor_teacher_id=t and student_id=s and report_month=m)<>2 then raise exception 'M143D4_COUNSELOR_AUDIT';end if;
 if (select count(*) from public.m101_academic_write_audits where actor_id=staff and student_id=s and (kind='profile' or (kind='attitudes' and report_month=m)))<>2 then raise exception 'M143D4_ACADEMIC_AUDIT';end if;
 if (select count(*) from m042_audit_prototype.academic_action_events where actor_id=staff and target_id=a and action='draft_snapshot_create' and outcome='success')<>1 or (select count(distinct format) from m042_audit_prototype.academic_action_events where actor_id=staff and target_id=a and action='draft_export' and outcome='success')<>2 then raise exception 'M143D4_ARCHIVE_AUDIT';end if;
 if exists(select 1 from public.m047_staff_sessions where staff_id=staff and revoked_at is null) or exists(select 1 from m143_teacher_private.sessions where teacher_id=t and revoked_at is null) or exists(select 1 from m140_counselor_private.sessions where teacher_id=t and revoked_at is null) then raise exception 'M143D4_SESSION_NOT_REVOKED';end if;
end;$check$;
rollback;
\echo M-143D4 observer PASS: actual persisted journal/counselor/academic/archive, exact audits and revoked sessions
