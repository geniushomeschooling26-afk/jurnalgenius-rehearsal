-- M-143E3B1: immutable journal projection outbox. No hosted receiver or backfill.
-- Capture committed source values at journal revision; later master renames do not rewrite old jobs.
create role m143_sheet_enqueue_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create role m143_sheet_worker_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_sheet_private;
revoke all on schema m143_sheet_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_sheet_private to m143_sheet_enqueue_owner,m143_sheet_worker_owner;
grant usage on schema m143_sheet_private to service_role;
grant usage on schema public to m143_sheet_enqueue_owner,m143_sheet_worker_owner;

create table m143_sheet_private.control(singleton boolean primary key check(singleton),enabled boolean not null default false);
insert into m143_sheet_private.control values(true,false);
create table m143_sheet_private.workers(
 id uuid primary key default gen_random_uuid(),
 digest text not null unique check(digest ~ '^[a-f0-9]{64}$'),
 enabled boolean not null default false,
 expires_at timestamptz not null
);
create table m143_sheet_private.outbox(
 id uuid primary key default gen_random_uuid(),
 journal_id uuid not null references public.journals(id),
 source_revision integer not null check(source_revision>=0),
 payload_text text not null check(octet_length(payload_text) between 2 and 900000),
 digest text not null check(digest=encode(sha256(convert_to(payload_text,'UTF8')),'hex')),
 created_at timestamptz not null default clock_timestamp(),
 state text not null default 'pending' check(state in ('pending','leased','retry','delivered')),
 attempts bigint not null default 0 check(attempts>=0),
 next_attempt_at timestamptz not null default clock_timestamp(),
 lease_token uuid, lease_worker uuid references m143_sheet_private.workers(id), lease_until timestamptz,
 delivered_at timestamptz, receipt uuid,
 last_error text check(last_error in ('TRANSPORT_UNKNOWN','INVALID_RECEIPT','RECEIVER_REJECTED')),
 unique(journal_id,source_revision),
 check((state='leased')=(lease_token is not null and lease_worker is not null and lease_until is not null)),
 check(state='leased' or (lease_token is null and lease_worker is null and lease_until is null)),
 check((state='delivered')=(delivered_at is not null and receipt is not null)),
 check(state='delivered' or (delivered_at is null and receipt is null)),
 check(receipt is null or receipt=id)
);
create index m143_sheet_claim_idx on m143_sheet_private.outbox(next_attempt_at,id) where state in ('pending','retry','leased');
alter table m143_sheet_private.control enable row level security;
alter table m143_sheet_private.workers enable row level security;
alter table m143_sheet_private.outbox enable row level security;
revoke all on m143_sheet_private.control,m143_sheet_private.workers,m143_sheet_private.outbox from public,anon,authenticated,service_role;

grant select(id,teacher_id,subject_id,journal_date,material,session_key,sheet_sync_revision) on public.journals to m143_sheet_enqueue_owner;
grant select(journal_id,student_id,attendance,attendance_note,score,academic_note,attitude_note) on public.journal_students to m143_sheet_enqueue_owner;
grant select(id,code,name,category,level) on public.students to m143_sheet_enqueue_owner;
grant select(id,name) on public.teachers,public.subjects to m143_sheet_enqueue_owner;
grant insert(journal_id,source_revision,payload_text,digest) on m143_sheet_private.outbox to m143_sheet_enqueue_owner;
create policy m143_sheet_enqueue_job on m143_sheet_private.outbox for insert to m143_sheet_enqueue_owner with check(state='pending' and attempts=0);
create policy m143_sheet_source_0 on public.journals for select to m143_sheet_enqueue_owner using(true);
create policy m143_sheet_source_1 on public.journal_students for select to m143_sheet_enqueue_owner using(true);
create policy m143_sheet_source_2 on public.students for select to m143_sheet_enqueue_owner using(true);
create policy m143_sheet_source_3 on public.teachers for select to m143_sheet_enqueue_owner using(true);
create policy m143_sheet_source_4 on public.subjects for select to m143_sheet_enqueue_owner using(true);

grant select,update(enabled) on m143_sheet_private.control,m143_sheet_private.workers to m143_sheet_worker_owner;
grant select on m143_sheet_private.outbox to m143_sheet_worker_owner;
grant update(state,attempts,next_attempt_at,lease_token,lease_worker,lease_until,delivered_at,receipt,last_error) on m143_sheet_private.outbox to m143_sheet_worker_owner;
create policy m143_sheet_control_read on m143_sheet_private.control for select to m143_sheet_worker_owner using(true);
create policy m143_sheet_control_lock on m143_sheet_private.control for update to m143_sheet_worker_owner using(true) with check(false);
create policy m143_sheet_worker_read on m143_sheet_private.workers for select to m143_sheet_worker_owner using(true);
create policy m143_sheet_worker_lock on m143_sheet_private.workers for update to m143_sheet_worker_owner using(true) with check(false);
create policy m143_sheet_job_read on m143_sheet_private.outbox for select to m143_sheet_worker_owner using(true);
create policy m143_sheet_job_state on m143_sheet_private.outbox for update to m143_sheet_worker_owner using(true) with check(true);

set local role m143_sheet_enqueue_owner;
create function m143_sheet_private.enqueue_journal()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare doc jsonb;raw text;members jsonb;current_revision integer;
begin
 -- Only the successful guarded writer audit, after membership and gate updates.
 if tg_table_schema<>'public' or tg_table_name not in ('m104_journal_write_audits','m143_teacher_journal_audits') or tg_op<>'INSERT' then raise exception 'M143_SHEET_TRIGGER_CONTEXT';end if;
 select j.sheet_sync_revision,jsonb_build_object('schema','jg-sheet-projection-v1','journalId',j.id,'revision',j.sheet_sync_revision,
 'sessionKey',j.session_key,'date',to_char(j.journal_date,'YYYY-MM-DD'),'material',j.material,
 'teacher',jsonb_build_object('id',t.id,'name',t.name),'subject',jsonb_build_object('id',sub.id,'name',sub.name))
 into strict current_revision,doc from public.journals j join public.teachers t on t.id=j.teacher_id join public.subjects sub on sub.id=j.subject_id where j.id=new.journal_id;
 if current_revision<>new.revision_after then raise exception 'M143_SHEET_REVISION_DRIFT';end if;
 select coalesce(jsonb_agg(jsonb_build_object('studentId',s.id,'code',s.code,'name',s.name,'category',s.category,'level',s.level,
 'attendance',js.attendance,'attendanceNote',coalesce(js.attendance_note,''),'score',js.score,
 'academicNote',coalesce(js.academic_note,''),'attitudeNote',coalesce(js.attitude_note,'')) order by s.id),'[]'::jsonb)
 into members from public.journal_students js join public.students s on s.id=js.student_id where js.journal_id=new.journal_id;
 if jsonb_array_length(members) not between 1 and 100 then raise exception 'M143_SHEET_MEMBERS';end if;
 raw:=(doc||jsonb_build_object('students',members))::text;
 if octet_length(raw)>900000 then raise exception 'M143_SHEET_PAYLOAD_TOO_LARGE';end if;
 insert into m143_sheet_private.outbox(journal_id,source_revision,payload_text,digest)
 values(new.journal_id,current_revision,raw,encode(sha256(convert_to(raw,'UTF8')),'hex'));
 return new;
end;$fn$;
reset role;
revoke all on function m143_sheet_private.enqueue_journal() from public,anon,authenticated,service_role;
create trigger m143_sheet_enqueue after insert on public.m104_journal_write_audits for each row execute function m143_sheet_private.enqueue_journal();
create trigger m143_sheet_enqueue after insert on public.m143_teacher_journal_audits for each row execute function m143_sheet_private.enqueue_journal();
alter table public.m104_journal_write_audits enable always trigger m143_sheet_enqueue;
alter table public.m143_teacher_journal_audits enable always trigger m143_sheet_enqueue;

set local role m143_sheet_worker_owner;
create function m143_sheet_private.worker_access(p_digest text,p_action text,p_journal uuid,p_job uuid,p_lease uuid,p_revision integer,p_payload_digest text,p_receipt uuid,p_error text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare w uuid;expiry timestamptz;j m143_sheet_private.outbox%rowtype;now_at timestamptz;
 denied jsonb:=jsonb_build_object('success',false,'code','SHEET_WORKER_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('claim','ack','fail') then return denied;end if;
 if p_action='claim' then
  if p_job is not null or p_lease is not null or p_revision is not null or p_payload_digest is not null or p_receipt is not null or p_error is not null then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 elsif p_journal is null or p_job is null or p_lease is null or p_revision is null or p_revision<0 or p_payload_digest is null or p_payload_digest !~ '^[a-f0-9]{64}$'
 or (p_action='ack' and (p_receipt is distinct from p_job or p_error is not null))
 or (p_action='fail' and (p_receipt is not null or p_error is null or p_error not in ('TRANSPORT_UNKNOWN','INVALID_RECEIPT','RECEIVER_REJECTED'))) then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 perform 1 from m143_sheet_private.control where singleton and enabled for share;
 if not found then return denied;end if;
 select id,expires_at into w,expiry from m143_sheet_private.workers where digest=p_digest and enabled and expires_at>clock_timestamp() for share;
 if not found then return denied;end if;
 if p_action='claim' then
  select o.* into j from m143_sheet_private.outbox o
  where (p_journal is null or o.journal_id=p_journal)
  and ((o.state in ('pending','retry') and o.next_attempt_at<=clock_timestamp()) or (o.state='leased' and o.lease_until<=clock_timestamp()))
  and not exists(select 1 from m143_sheet_private.outbox newer where newer.journal_id=o.journal_id and newer.source_revision>o.source_revision)
  order by o.next_attempt_at,o.id limit 1 for update of o skip locked;
  if expiry<=clock_timestamp() then return denied;end if;
  if j.id is null then return jsonb_build_object('success',true,'job',null);end if;
  now_at:=clock_timestamp();
  update m143_sheet_private.outbox set state='leased',attempts=attempts+1,lease_token=gen_random_uuid(),lease_worker=w,
   lease_until=least(now_at+interval '60 seconds',expiry),last_error=null where id=j.id returning * into j;
  return jsonb_build_object('success',true,'job',jsonb_build_object('id',j.id,'journalId',j.journal_id,'revision',j.source_revision,'digest',j.digest,'payload',j.payload_text,'lease',j.lease_token,'leaseUntil',j.lease_until,'attempt',j.attempts));
 end if;
 select * into j from m143_sheet_private.outbox where id=p_job and journal_id=p_journal for update;
 now_at:=clock_timestamp();
 if expiry<=now_at then return denied;end if;
 if j.id is null or j.source_revision<>p_revision or j.digest<>p_payload_digest or j.state<>'leased' or j.lease_worker is distinct from w or j.lease_token is distinct from p_lease or j.lease_until<=now_at then return jsonb_build_object('success',false,'code','SHEET_LEASE_DENIED');end if;
 if exists(select 1 from m143_sheet_private.outbox newer where newer.journal_id=j.journal_id and newer.source_revision>j.source_revision) then return jsonb_build_object('success',false,'code','SHEET_SUPERSEDED');end if;
 if p_action='ack' then
  update m143_sheet_private.outbox set state='delivered',delivered_at=now_at,receipt=p_receipt,lease_token=null,lease_worker=null,lease_until=null,last_error=null where id=j.id;
 else
  update m143_sheet_private.outbox set state='retry',next_attempt_at=now_at+make_interval(secs=>least(300,5*least(j.attempts,60))::double precision),last_error=p_error,lease_token=null,lease_worker=null,lease_until=null where id=j.id;
 end if;
 return jsonb_build_object('success',true,'jobId',j.id,'journalId',j.journal_id,'revision',j.source_revision,'state',case when p_action='ack' then 'delivered' else 'retry' end);
end;$fn$;
reset role;
revoke create on schema m143_sheet_private from m143_sheet_enqueue_owner,m143_sheet_worker_owner;
create function public.m143_sheet_worker(p_digest text,p_action text,p_journal uuid,p_job uuid,p_lease uuid,p_revision integer,p_payload_digest text,p_receipt uuid,p_error text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_sheet_private.worker_access(p_digest,p_action,p_journal,p_job,p_lease,p_revision,p_payload_digest,p_receipt,p_error);
$fn$;
revoke all on function public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text),m143_sheet_private.worker_access(text,text,uuid,uuid,uuid,integer,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.m143_sheet_worker(text,text,uuid,uuid,uuid,integer,text,uuid,text),m143_sheet_private.worker_access(text,text,uuid,uuid,uuid,integer,text,uuid,text) to service_role;
