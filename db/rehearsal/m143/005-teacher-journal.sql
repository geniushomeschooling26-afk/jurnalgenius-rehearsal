-- M-143D2A candidate: independent teacher credentials, exact assignments; operator enrollment only.
create role m143_teacher_session_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_teacher_private;
revoke all on schema m143_teacher_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_teacher_private to m143_teacher_session_owner;
grant usage on schema m143_teacher_private to m143_journal_owner,service_role;
create table m143_teacher_private.accounts(
 login text primary key check(login ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
 teacher_id uuid not null unique references public.teachers(id),
 password_hash text not null check(password_hash ~ '^scrypt-v1:16384:8:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$'),
 enabled boolean not null default false
);
create table m143_teacher_private.sessions(
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 teacher_id uuid not null references public.teachers(id),
 auth_epoch bigint not null check(auth_epoch>=0),expires_at timestamptz not null,revoked_at timestamptz
);
create index m143_teacher_sessions_teacher_idx on m143_teacher_private.sessions(teacher_id);
create table m143_teacher_private.assignments(
 teacher_id uuid not null references public.teachers(id),
 student_id uuid not null references public.students(id),
 subject_id uuid not null references public.subjects(id),
 report_month date not null check(report_month=date_trunc('month',report_month)::date),
 enabled boolean not null default false,
 primary key(teacher_id,student_id,subject_id,report_month)
);
create index m143_teacher_assignments_roster_idx on m143_teacher_private.assignments(teacher_id,subject_id,report_month,student_id);
create table public.m143_teacher_journal_audits(
 request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
 actor_teacher_id uuid not null references public.teachers(id),
 journal_id uuid not null references public.journals(id),
 operation text not null check(operation in ('create','replace')),old_month date,new_month date not null,
 affected_students uuid[] not null check(cardinality(affected_students)>0),
 revision_after integer not null check(revision_after>=0),created_at timestamptz not null default clock_timestamp()
);
alter table m143_teacher_private.accounts enable row level security;
alter table m143_teacher_private.sessions enable row level security;
alter table m143_teacher_private.assignments enable row level security;
alter table public.m143_teacher_journal_audits enable row level security;
revoke all on m143_teacher_private.accounts,m143_teacher_private.sessions,m143_teacher_private.assignments,public.m143_teacher_journal_audits from public,anon,authenticated,service_role;
grant usage on schema public to m143_teacher_session_owner;
grant select,update(enabled) on m143_teacher_private.accounts to m143_teacher_session_owner;
create policy m143_teacher_account_read on m143_teacher_private.accounts for select to m143_teacher_session_owner using(true);
create policy m143_teacher_account_lock on m143_teacher_private.accounts for update to m143_teacher_session_owner using(true) with check(false);
grant select,insert,update(revoked_at) on m143_teacher_private.sessions to m143_teacher_session_owner;
create policy m143_teacher_session_read on m143_teacher_private.sessions for select to m143_teacher_session_owner using(true);
create policy m143_teacher_session_insert on m143_teacher_private.sessions for insert to m143_teacher_session_owner with check(revoked_at is null and expires_at<=clock_timestamp()+interval '4 hours');
create policy m143_teacher_session_revoke on m143_teacher_private.sessions for update to m143_teacher_session_owner using(true) with check(revoked_at is not null);
grant select,update(is_active) on public.teachers to m143_teacher_session_owner;
create policy m143_teacher_auth_teacher_read on public.teachers for select to m143_teacher_session_owner using(true);
create policy m143_teacher_auth_teacher_lock on public.teachers for update to m143_teacher_session_owner using(true) with check(false);
grant select,update(revision) on public.m082_master_epoch to m143_teacher_session_owner;
create policy m143_teacher_auth_epoch_read on public.m082_master_epoch for select to m143_teacher_session_owner using(true);
create policy m143_teacher_auth_epoch_lock on public.m082_master_epoch for update to m143_teacher_session_owner using(true) with check(false);
grant select,update(revoked_at) on m143_teacher_private.sessions to m143_journal_owner;
create policy m143_teacher_writer_session_read on m143_teacher_private.sessions for select to m143_journal_owner using(true);
create policy m143_teacher_writer_session_lock on m143_teacher_private.sessions for update to m143_journal_owner using(true) with check(false);
grant select,update(enabled) on m143_teacher_private.assignments to m143_journal_owner;
create policy m143_teacher_writer_assignment_read on m143_teacher_private.assignments for select to m143_journal_owner using(true);
create policy m143_teacher_writer_assignment_lock on m143_teacher_private.assignments for update to m143_journal_owner using(true) with check(false);
grant insert(request_id,actor_teacher_id,journal_id,operation,old_month,new_month,affected_students,revision_after) on public.m143_teacher_journal_audits to m143_journal_owner;
create policy m143_teacher_audit_append on public.m143_teacher_journal_audits for insert to m143_journal_owner with check(true);
set local role m143_teacher_session_owner;
create function m143_teacher_private.account_revocation() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
begin
 update m143_teacher_private.sessions set revoked_at=clock_timestamp() where teacher_id=old.teacher_id and revoked_at is null;
 return null;
end;$fn$;
create function m143_teacher_private.session_access(p_action text,p_login text,p_hash text,p_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare a m143_teacher_private.accounts%rowtype;e bigint;expiry timestamptz;
begin
 if p_action='revoke' then
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_login is not null or p_hash is not null then return null;end if;
  update m143_teacher_private.sessions set revoked_at=coalesce(revoked_at,clock_timestamp()) where digest=p_digest;
  return jsonb_build_object('revoked',true);
 end if;
 if p_action is null or p_action not in ('lookup','issue') or p_login is null or p_login !~ '^[a-z0-9][a-z0-9._-]{2,63}$' then return null;end if;
 select * into a from m143_teacher_private.accounts where login=p_login and enabled for share;
 if not found then return null;end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 select m140_counselor_epoch into e from public.teachers where id=a.teacher_id and is_active for share;
 if not found then return null;end if;
 if p_action='lookup' then
  if p_hash is not null or p_digest is not null then return null;end if;
  return jsonb_build_object('passwordHash',a.password_hash);
 end if;
 if p_hash is distinct from a.password_hash or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then return null;end if;
 expiry:=clock_timestamp()+interval '4 hours';
 insert into m143_teacher_private.sessions(digest,teacher_id,auth_epoch,expires_at) values(p_digest,a.teacher_id,e,expiry);
 return jsonb_build_object('issued',true,'expiresAt',expiry);
end;$fn$;
reset role;
revoke create on schema m143_teacher_private from m143_teacher_session_owner;
create trigger m143_teacher_account_revoke after update or delete on m143_teacher_private.accounts for each row execute function m143_teacher_private.account_revocation();
revoke all on function m143_teacher_private.account_revocation() from public,anon,authenticated,service_role;

grant create on schema m143_journal_private to m143_journal_owner;
set local role m143_journal_owner;
create function m143_journal_private.teacher_write(
  p_session_digest text,p_operation text,p_payload jsonb,
  p_expected_revision integer,p_request_id text,p_subject uuid
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m104$
declare
  v_actor uuid;
  v_session m143_teacher_private.sessions%rowtype;
  v_teacher_name text;
  v_subject uuid;
  v_old_subject uuid;
  v_old_teacher uuid;
  v_assignment record;
  v_epoch bigint;
  v_key text;
  v_original_key text;
  v_new_key text;
  v_keys text[];
  v_journal_id uuid;
  v_current_revision integer;
  v_old_date date;
  v_new_date date;
  v_old_month date;
  v_new_month date;
  v_old_ids uuid[] := array[]::uuid[];
  v_new_ids uuid[] := array[]::uuid[];
  v_recheck_ids uuid[] := array[]::uuid[];
  v_all_ids uuid[];
  v_s jsonb;
  v_student_id uuid;
  v_grant boolean;
  v_result jsonb;
  v_final_revision integer;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
     or p_operation is null or p_operation not in ('create','replace')
     or p_payload is null or jsonb_typeof(p_payload)<>'object'
     or length(p_payload::text)>32000
     or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
     or p_expected_revision is null or p_expected_revision<0
     or (p_operation='create' and p_expected_revision<>0)
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;

  v_new_key:=nullif(btrim(p_payload->>'sessionKey'),'');
  v_original_key:=nullif(btrim(p_payload->>'originalSessionKey'),'');
  if v_new_key is null or length(v_new_key)>140
     or (p_operation='replace' and (v_original_key is null
       or length(v_original_key)>140))
     or (p_operation='create' and v_original_key is not null)
     or coalesce(jsonb_typeof(p_payload->'siswa'),'')<>'array'
     or jsonb_array_length(p_payload->'siswa') not between 1 and 100
     or coalesce(p_payload->>'tanggal','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  v_new_date:=(p_payload->>'tanggal')::date;
  v_new_month:=date_trunc('month',v_new_date)::date;
  select * into v_session from m143_teacher_private.sessions where digest=p_session_digest and revoked_at is null and expires_at>clock_timestamp() for share;
  if not found then return jsonb_build_object('success',false,'code','TEACHER_SCOPE_DENIED');end if;
  v_actor:=v_session.teacher_id;
  select revision into strict v_epoch from public.m082_master_epoch where id=1 for share;
  select name into v_teacher_name from public.teachers where id=v_actor and is_active and m140_counselor_epoch=v_session.auth_epoch;
  if not found then return jsonb_build_object('success',false,'code','TEACHER_SCOPE_DENIED');end if;
  -- Never accept the caller's teacher name or identity as authorization.
  if p_payload ? 'kakakPengajar' then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  p_payload:=p_payload||jsonb_build_object('kakakPengajar',v_teacher_name);
  select id into v_subject from public.subjects where id=p_subject and is_active;
  if not found then return jsonb_build_object('success',false,'code','TEACHER_SCOPE_DENIED');end if;
  p_payload:=p_payload||jsonb_build_object('mataPelajaran',(select name from public.subjects where id=v_subject));
  select array_agg(k order by k) into v_keys
  from (select distinct unnest(array[v_original_key,v_new_key]) as k) q
  where k is not null;
  foreach v_key in array v_keys loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('m104:session:'||v_key,0));
  end loop;

  if p_operation='replace' then
    select j.id,j.journal_date,j.sheet_sync_revision,j.teacher_id,j.subject_id
      into v_journal_id,v_old_date,v_current_revision,v_old_teacher,v_old_subject
    from public.journals j where j.session_key=v_original_key for update;
    if v_journal_id is null or v_old_teacher<>v_actor then
      return jsonb_build_object('success',false,'code','TEACHER_SCOPE_DENIED');end if;
    select coalesce(array_agg(js.student_id order by js.student_id),
      array[]::uuid[]) into v_old_ids
    from public.journal_students js where js.journal_id=v_journal_id;
    v_old_month:=date_trunc('month',v_old_date)::date;
  end if;
  for v_s in select value from jsonb_array_elements(p_payload->'siswa') loop
    if jsonb_typeof(v_s)<>'object' then
      return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
    select st.id into v_student_id
    from public.students st
    where st.code=btrim(v_s->>'id') and st.category=btrim(v_s->>'kategori')
      and st.is_active=true;
    if v_student_id is null then
      return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');end if;
    if v_student_id=any(v_new_ids) then
      return jsonb_build_object('success',false,'code','DUPLICATE_STUDENT');end if;
    v_new_ids:=array_append(v_new_ids,v_student_id);
  end loop;

  select array_agg(distinct x.id order by x.id) into v_all_ids
  from unnest(v_old_ids||v_new_ids) x(id);
  -- Both old and new assignment tuples must be authorized, even for a removed member.
  for v_assignment in select distinct q.student_id,q.subject_id,q.report_month from (
    select unnest(v_old_ids) student_id,v_old_subject subject_id,v_old_month report_month
    union all select unnest(v_new_ids),v_subject,v_new_month
  ) q order by q.student_id,q.subject_id,q.report_month loop
    perform 1 from m143_teacher_private.assignments a where a.teacher_id=v_actor and a.student_id=v_assignment.student_id and a.subject_id=v_assignment.subject_id and a.report_month=v_assignment.report_month and a.enabled for share;
    if not found then return jsonb_build_object('success',false,'code','TEACHER_SCOPE_DENIED');end if;
  end loop;
  foreach v_student_id in array v_all_ids loop
    perform 1 from public.m059_student_write_gates where student_id=v_student_id for update;
    if not found then return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
  end loop;

  -- Re-resolve after acquiring gates: a concurrent student code/category change
  -- must not redirect a payload to an unauthorized or unlocked student.
  for v_s in select value from jsonb_array_elements(p_payload->'siswa') loop
    select st.id into v_student_id from public.students st
    where st.code=btrim(v_s->>'id') and st.category=btrim(v_s->>'kategori') and st.is_active=true;
    if v_student_id is null then return jsonb_build_object('success',false,'code','STUDENT_IDENTITY_CHANGED');end if;
    v_recheck_ids:=array_append(v_recheck_ids,v_student_id);
  end loop;
  if v_recheck_ids is distinct from v_new_ids then return jsonb_build_object('success',false,'code','STUDENT_IDENTITY_CHANGED');end if;
  if v_session.expires_at<=clock_timestamp() then return jsonb_build_object('success',false,'code','TEACHER_SCOPE_DENIED');end if;
  if p_operation='replace' then
    if v_current_revision<>p_expected_revision then
      return jsonb_build_object('success',false,'code','VERSION_CONFLICT');end if;
    if v_old_ids is distinct from (
      select coalesce(array_agg(js.student_id order by js.student_id),
        array[]::uuid[]) from public.journal_students js
      where js.journal_id=v_journal_id
    ) then
      raise exception 'M104_MEMBERSHIP_DRIFT' using errcode='40001';end if;
    v_result:=m143_journal_private.update_journal_from_payload(p_payload);
  else
    v_result:=m143_journal_private.create_journal_from_payload(p_payload);
  end if;

  if v_result->'success' is distinct from 'true'::jsonb then
    return v_result; -- No audit/revision for invalid or conflicted writes.
  end if;
  v_journal_id:=(v_result->'data'->>'journalId')::uuid;
  select sheet_sync_revision into strict v_final_revision
    from public.journals where id=v_journal_id;

  foreach v_student_id in array v_all_ids loop
    update public.m059_student_write_gates
      set revision=revision+1,updated_at=clock_timestamp()
      where student_id=v_student_id;
  end loop;
  insert into public.m143_teacher_journal_audits(
    request_id,actor_teacher_id,journal_id,operation,old_month,new_month,
    affected_students,revision_after
  ) values(
    p_request_id,v_actor,v_journal_id,p_operation,v_old_month,v_new_month,
    v_all_ids,v_final_revision
  );
  return jsonb_build_object('success',true,'journalId',v_journal_id,
    'operation',p_operation,'revision',v_final_revision,
    'teacherId',v_actor,'affectedStudents',v_all_ids,
    'oldMonth',v_old_month,'newMonth',v_new_month,'masterEpoch',v_epoch);
end;
$m104$;

create function m143_journal_private.teacher_read(p_digest text,p_action text,p_month date,p_subject uuid,p_journal uuid,p_cursor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare s m143_teacher_private.sessions%rowtype;t public.teachers%rowtype;j public.journals%rowtype;rows jsonb;ids uuid[];sid uuid;rec record;last_id uuid;cnt int;
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','subjects','roster','history','detail') or (p_action in ('subjects','roster','history') and (p_month is null or p_month<>date_trunc('month',p_month)::date)) or (p_action='roster' and p_subject is null) or (p_action='detail' and p_journal is null) then return null;end if;
 if (p_action='bootstrap' and (p_month is not null or p_subject is not null or p_journal is not null or p_cursor is not null)) or (p_action<>'detail' and p_journal is not null) or (p_action<>'roster' and p_subject is not null) or (p_action='detail' and (p_month is not null or p_cursor is not null)) then return null;end if;
 select * into s from m143_teacher_private.sessions where digest=p_digest and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then return null;end if;
 perform 1 from public.m082_master_epoch where id=1 for share;
 if not found then return null;end if;
 select * into t from public.teachers where id=s.teacher_id and is_active and m140_counselor_epoch=s.auth_epoch;
 if not found then return null;end if;
 if p_action='bootstrap' then return jsonb_build_object('success',true,'teacher',jsonb_build_object('id',t.id,'name',t.name));end if;
 if p_action='subjects' then
  -- No roster disclosure: only subjects with a currently locked assignment.
  select coalesce(jsonb_agg(q.dto order by q.id),'[]'::jsonb),count(*) into rows,cnt from (
   select sub.id,jsonb_build_object('id',sub.id,'name',sub.name) dto from public.subjects sub
   where sub.is_active and (p_cursor is null or sub.id>p_cursor) and exists(select 1 from m143_teacher_private.assignments a where a.teacher_id=t.id and a.subject_id=sub.id and a.report_month=p_month and a.enabled for share)
   order by sub.id limit 51) q;
 elsif p_action='roster' then
  select array_agg(q.student_id order by q.student_id) into ids from (
   select a.student_id from m143_teacher_private.assignments a join public.subjects sub on sub.id=a.subject_id and sub.is_active where a.teacher_id=t.id and a.subject_id=p_subject and a.report_month=p_month and a.enabled and (p_cursor is null or a.student_id>p_cursor) order by a.student_id limit 51 for share of a) q;
  rows:='[]'::jsonb;cnt:=coalesce(cardinality(ids),0);
  foreach sid in array coalesce(ids,array[]::uuid[]) loop
   perform 1 from public.m059_student_write_gates where student_id=sid for share;
   if not found then raise exception 'M143_TEACHER_GATE_MISSING';end if;
   select id,code,name,category,level,is_active into rec from public.students where id=sid;
   rows:=rows||jsonb_build_array(jsonb_build_object('id',rec.id,'code',rec.code,'name',rec.name,'category',rec.category,'level',rec.level,'active',rec.is_active));
  end loop;
 elsif p_action='history' then
  -- Own metadata only, no student names/notes; detail requires current grants.
  select coalesce(jsonb_agg(q.dto order by q.id),'[]'::jsonb),count(*) into rows,cnt from (
   select j0.id,jsonb_build_object('id',j0.id,'sessionKey',j0.session_key,'date',j0.journal_date,'subjectId',j0.subject_id,'material',j0.material,'revision',j0.sheet_sync_revision) dto
   from public.journals j0 where j0.teacher_id=t.id and j0.journal_date>=p_month and j0.journal_date<(p_month+interval '1 month')::date and (p_cursor is null or j0.id>p_cursor) order by j0.id limit 51) q;
 else
  select * into j from public.journals where id=p_journal and teacher_id=t.id for share;
  if not found then return null;end if;
  select array_agg(student_id order by student_id) into ids from public.journal_students where journal_id=j.id;
  if coalesce(cardinality(ids),0) not between 1 and 100 then return null;end if;
  foreach sid in array ids loop
   perform 1 from m143_teacher_private.assignments a where a.teacher_id=t.id and a.student_id=sid and a.subject_id=j.subject_id and a.report_month=date_trunc('month',j.journal_date)::date and a.enabled for share;
   if not found then return null;end if;
  end loop;
  foreach sid in array ids loop
   perform 1 from public.m059_student_write_gates where student_id=sid for share;
   if not found then return null;end if;
  end loop;
  select jsonb_agg(jsonb_build_object('id',st.code,'kategori',st.category,'nama',st.name,'kelas',st.level,'status',js.attendance,'nilai',js.score,'keterangan',coalesce(js.attendance_note,''),'catatanAkademis',coalesce(js.academic_note,''),'catatanSikap',coalesce(js.attitude_note,'')) order by st.id) into rows from public.journal_students js join public.students st on st.id=js.student_id where js.journal_id=j.id;
  if s.expires_at<=clock_timestamp() then return null;end if;
  return jsonb_build_object('success',true,'journal',jsonb_build_object('id',j.id,'sessionKey',j.session_key,'date',j.journal_date,'subjectId',j.subject_id,'material',j.material,'revision',j.sheet_sync_revision,'students',rows));
 end if;
 if s.expires_at<=clock_timestamp() then return null;end if;
 if cnt>50 then rows:=rows-50;last_id:=(rows->49->>'id')::uuid;end if;
 return jsonb_build_object('success',true,'rows',rows,'nextCursor',last_id);
end;$fn$;

reset role;
revoke create on schema m143_journal_private from m143_journal_owner;
create function public.m143_teacher_session(p_action text,p_login text,p_hash text,p_digest text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m143_teacher_private.session_access(p_action,p_login,p_hash,p_digest); $fn$;
create function public.m143_teacher_write(p_session_digest text,p_operation text,p_payload jsonb,p_expected_revision integer,p_request_id text,p_subject uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m143_journal_private.teacher_write(p_session_digest,p_operation,p_payload,p_expected_revision,p_request_id,p_subject); $fn$;
create function public.m143_teacher_read(p_digest text,p_action text,p_month date,p_subject uuid,p_journal uuid,p_cursor uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$ select m143_journal_private.teacher_read(p_digest,p_action,p_month,p_subject,p_journal,p_cursor); $fn$;
revoke all on function public.m143_teacher_session(text,text,text,text),m143_teacher_private.session_access(text,text,text,text),public.m143_teacher_write(text,text,jsonb,integer,text,uuid),m143_journal_private.teacher_write(text,text,jsonb,integer,text,uuid),public.m143_teacher_read(text,text,date,uuid,uuid,uuid),m143_journal_private.teacher_read(text,text,date,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m143_teacher_session(text,text,text,text),m143_teacher_private.session_access(text,text,text,text),public.m143_teacher_write(text,text,jsonb,integer,text,uuid),m143_journal_private.teacher_write(text,text,jsonb,integer,text,uuid),public.m143_teacher_read(text,text,date,uuid,uuid,uuid),m143_journal_private.teacher_read(text,text,date,uuid,uuid,uuid) to service_role;
