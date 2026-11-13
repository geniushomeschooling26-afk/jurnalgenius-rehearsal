-- M-143C2 review candidate only, after A+B+C1; no hosted deployment.
-- Source-built immutable draft archive, never accepts caller snapshot or hash.
-- Preserve existing archive bytes and hash. Version the digest instead of rehashing history.
alter table public.student_report_draft_archives add column digest_scheme text not null default 'legacy-node-v1' check(digest_scheme in ('legacy-node-v1','pg-jsonb-v1'));
alter table public.student_report_draft_archives alter column digest_scheme set default 'pg-jsonb-v1';
alter table public.student_report_draft_archives add constraint m143_archive_db_hash check(digest_scheme='legacy-node-v1' or snapshot_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(snapshot_data::text,'UTF8')),'hex'));
revoke all on public.student_report_draft_archives from public,anon,authenticated,service_role;
create role m143_archive_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_archive_private;
revoke all on schema m143_archive_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_archive_private to m143_archive_owner;
grant usage on schema m143_archive_private to service_role;
grant usage on schema public,m042_audit_prototype,m136_maintenance_private to m143_archive_owner;
grant select on public.m047_staff_sessions to m143_archive_owner;
grant update(revoked_at) on public.m047_staff_sessions to m143_archive_owner;
create policy m143_archive_lock_0_read on public.m047_staff_sessions for select to m143_archive_owner using(true);
create policy m143_archive_lock_0_only on public.m047_staff_sessions for update to m143_archive_owner using(true) with check(false);
grant select on m042_audit_prototype.staff_identities to m143_archive_owner;
grant update(active) on m042_audit_prototype.staff_identities to m143_archive_owner;
create policy m143_archive_lock_1_read on m042_audit_prototype.staff_identities for select to m143_archive_owner using(true);
create policy m143_archive_lock_1_only on m042_audit_prototype.staff_identities for update to m143_archive_owner using(true) with check(false);
grant select on public.m049_staff_student_scopes to m143_archive_owner;
grant update(grant_kind) on public.m049_staff_student_scopes to m143_archive_owner;
create policy m143_archive_lock_2_read on public.m049_staff_student_scopes for select to m143_archive_owner using(true);
create policy m143_archive_lock_2_only on public.m049_staff_student_scopes for update to m143_archive_owner using(true) with check(false);
grant select on public.m082_master_epoch to m143_archive_owner;
grant update(revision) on public.m082_master_epoch to m143_archive_owner;
create policy m143_archive_lock_3_read on public.m082_master_epoch for select to m143_archive_owner using(true);
create policy m143_archive_lock_3_only on public.m082_master_epoch for update to m143_archive_owner using(true) with check(false);
grant select on public.m059_student_write_gates to m143_archive_owner;
grant update(revision) on public.m059_student_write_gates to m143_archive_owner;
create policy m143_archive_lock_4_read on public.m059_student_write_gates for select to m143_archive_owner using(true);
create policy m143_archive_lock_4_only on public.m059_student_write_gates for update to m143_archive_owner using(true) with check(false);
grant select on public.students to m143_archive_owner;
create policy m143_archive_source_0_read on public.students for select to m143_archive_owner using(true);
grant select on public.student_academic_profiles to m143_archive_owner;
create policy m143_archive_source_1_read on public.student_academic_profiles for select to m143_archive_owner using(true);
grant select on public.student_monthly_attitudes to m143_archive_owner;
create policy m143_archive_source_2_read on public.student_monthly_attitudes for select to m143_archive_owner using(true);
grant select on public.counselor_reports to m143_archive_owner;
create policy m143_archive_source_3_read on public.counselor_reports for select to m143_archive_owner using(true);
grant select on public.journals to m143_archive_owner;
create policy m143_archive_source_4_read on public.journals for select to m143_archive_owner using(true);
grant select on public.journal_students to m143_archive_owner;
create policy m143_archive_source_5_read on public.journal_students for select to m143_archive_owner using(true);
grant select on public.teachers to m143_archive_owner;
create policy m143_archive_source_6_read on public.teachers for select to m143_archive_owner using(true);
grant select on public.subjects to m143_archive_owner;
create policy m143_archive_source_7_read on public.subjects for select to m143_archive_owner using(true);
grant select on public.student_report_draft_archives to m143_archive_owner;
create policy m143_archive_source_8_read on public.student_report_draft_archives for select to m143_archive_owner using(true);
grant insert(student_id,report_month,snapshot_hash,snapshot_data,status,digest_scheme) on public.student_report_draft_archives to m143_archive_owner;
create policy m143_archive_insert on public.student_report_draft_archives for insert to m143_archive_owner with check(digest_scheme='pg-jsonb-v1' and status='draft');
grant insert(actor_id,request_id,login_ref,action,outcome,target_type,target_id,format) on m042_audit_prototype.academic_action_events to m143_archive_owner;
create policy m143_archive_audit_append on m042_audit_prototype.academic_action_events for insert to m143_archive_owner with check(action in ('draft_snapshot_create','draft_export') and target_type='draft_archive');

set local role m136_maintenance_owner;
create table m136_maintenance_private.archive_write_control(singleton boolean primary key check(singleton),writes_open boolean not null);
insert into m136_maintenance_private.archive_write_control values(true,false);
alter table m136_maintenance_private.archive_write_control enable row level security;
revoke all on m136_maintenance_private.archive_write_control from public,anon,authenticated,service_role;
grant select on m136_maintenance_private.archive_write_control to m143_archive_owner;
grant update(writes_open) on m136_maintenance_private.archive_write_control to m143_archive_owner;
create policy m143_archive_control_read on m136_maintenance_private.archive_write_control for select to m143_archive_owner using(true);
create policy m143_archive_control_lock on m136_maintenance_private.archive_write_control for update to m143_archive_owner using(true) with check(false);
create function m136_maintenance_private.enforce_archive_immutable()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare v_open boolean;
begin
 if tg_op<>'INSERT' then raise exception 'M143_ARCHIVE_IMMUTABLE' using errcode='55000';end if;
 select writes_open into v_open from m136_maintenance_private.archive_write_control where singleton for share;
 if v_open is distinct from true then raise exception 'M143_ARCHIVE_WRITES_BLOCKED' using errcode='55000';end if;
 return null;
end;$fn$;
revoke all on function m136_maintenance_private.enforce_archive_immutable() from public,anon,authenticated,service_role;
reset role;
create trigger m143_archive_immutable before insert or update or delete or truncate on public.student_report_draft_archives for each statement execute function m136_maintenance_private.enforce_archive_immutable();
alter table public.student_report_draft_archives enable always trigger m143_archive_immutable;

set local role m143_archive_owner;
create function m143_archive_private.expected_metadata(p_snapshot jsonb)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp as $fn$
declare
  v_missing jsonb:='[]'::jsonb;
  v_warnings jsonb;
  v_profile jsonb;
  v_attitudes jsonb;
begin
  if p_snapshot is null or pg_catalog.jsonb_typeof(p_snapshot) is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_snapshot->'profile') is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_snapshot->'attitudes') is distinct from 'object'
    or pg_catalog.jsonb_typeof(p_snapshot->'activities') is distinct from 'array'
    or not(p_snapshot ? 'counselor')
    or p_snapshot->'activityTruncated' not in ('true'::jsonb,'false'::jsonb)
  then
    return pg_catalog.jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');
  end if;
  v_profile:=p_snapshot->'profile';
  v_attitudes:=p_snapshot->'attitudes';

  if coalesce(v_profile->>'nis','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('NIS belum diisi');end if;
  if coalesce(v_profile->>'className','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Kelas belum diisi');end if;
  if coalesce(v_profile->>'guardianName','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Nama orang tua/wali belum diisi');end if;
  if coalesce(v_profile->>'program','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Program akademik belum diisi');end if;
  if coalesce(v_profile->>'birthDate','')=''
    or coalesce(v_profile->>'birthPlace','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Tempat/tanggal lahir belum lengkap');end if;
  if coalesce(v_profile->>'guardianPhone','')=''
    or coalesce(v_profile->>'guardianAddress','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Kontak/alamat wali belum lengkap');end if;
  if p_snapshot->'counselor' = 'null'::jsonb then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Belum ada laporan konselor yang dikirim');end if;
  if pg_catalog.jsonb_array_length(p_snapshot->'activities')=0 then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Belum ada catatan jurnal untuk siswa dan bulan ini');end if;
  if p_snapshot->'activityTruncated' = 'true'::jsonb then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Catatan jurnal melampaui batas pratinjau; data terpotong');end if;
  if coalesce(v_attitudes->>'kerajinan','')=''
    or coalesce(v_attitudes->>'kesopanan','')=''
    or coalesce(v_attitudes->>'kedisiplinan','')=''
    or coalesce(v_attitudes->>'tanggungJawab','')=''
    or coalesce(v_attitudes->>'toleransi','')=''
    or coalesce(v_attitudes->>'komunikasi','')='' then
    v_missing:=v_missing||pg_catalog.jsonb_build_array('Enam aspek sikap belum lengkap');end if;

  v_warnings:=pg_catalog.jsonb_build_array(
    'Pratinjau internal, BUKAN laporan final untuk orang tua.',
    'Kehadiran berikut dihitung per baris jurnal siswa, BUKAN jumlah sesi resmi; aturan kehadiran dalam sesi belum ditetapkan.',
    'Belum ada nomor sesi pada database jurnal. Skype/Independence juga tidak tercatat sebagai status absensi.',
    'Arti skala sikap A–D dan ketentuan tanda tangan belum disahkan. Nilai kosong tidak diisi otomatis.'
  );
  return pg_catalog.jsonb_build_object(
    'success',true,'missing',v_missing,'warnings',v_warnings
  );
end;
$fn$;
-- Private helper runs only under restricted archive owner, AFTER locks.
create function m143_archive_private.materialize(p_student uuid,p_month date) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare s public.students%rowtype; p public.student_academic_profiles%rowtype; a public.student_monthly_attitudes%rowtype; c public.counselor_reports%rowtype;
 v_entries jsonb;v_counts jsonb;v_count integer;v_snapshot jsonb;v_meta jsonb;
begin
 select * into s from public.students where id=p_student;
 if not found then return null;end if;
 select * into p from public.student_academic_profiles where student_id=p_student;
 select * into a from public.student_monthly_attitudes where student_id=p_student and report_month=p_month;
 select * into c from public.counselor_reports where student_id=p_student and report_month=p_month and status in ('submitted','verified');
 select count(*)::integer,coalesce(jsonb_agg(q.entry order by q.journal_date,q.subject collate "C",q.journal_id,q.member_id),'[]'::jsonb),
 jsonb_build_object('Hadir',count(*) filter(where q.attendance='Hadir'),'Sakit',count(*) filter(where q.attendance='Sakit'),'Izin',count(*) filter(where q.attendance='Izin'),'Alpa',count(*) filter(where q.attendance='Alpa'))
 into v_count,v_entries,v_counts
 from (
  select j.journal_date,sub.name subject,j.id journal_id,js.id member_id,js.attendance,
   jsonb_build_object('journalId',j.id,'date',j.journal_date,'session',null,'subject',sub.name,'teacher',t.name,'material',j.material,
    'attendance',js.attendance,'attendanceNote',coalesce(js.attendance_note,''),'score',js.score,'academicNote',coalesce(js.academic_note,''),'attitudeNote',coalesce(js.attitude_note,'')) entry
  from public.journal_students js join public.journals j on j.id=js.journal_id join public.teachers t on t.id=j.teacher_id join public.subjects sub on sub.id=j.subject_id
  where js.student_id=p_student and j.journal_date>=p_month and j.journal_date<(p_month+interval '1 month')::date
  order by j.journal_date,sub.name collate "C",j.id,js.id limit 1001
 ) q;
 if v_count>1000 then return jsonb_build_object('success',false,'code','TOO_MANY_ACTIVITIES');end if;
 v_snapshot:=jsonb_build_object('reportType','internal_preview','finalized',false,'issuable',false,'month',to_char(p_month,'YYYY-MM'),
 'student',jsonb_build_object('id',s.id,'code',s.code,'name',s.name,'level',s.level,'category',s.category,'isActive',s.is_active),
 'profile',jsonb_build_object('studentId',p_student,'version',coalesce(p.version,0),'nis',coalesce(p.nis,''),'className',coalesce(p.class_name,''),'birthPlace',coalesce(p.birth_place,''),'birthDate',coalesce(p.birth_date::text,''),'program',coalesce(p.program,''),'guardianName',coalesce(p.guardian_name,''),'guardianPhone',coalesce(p.guardian_phone,''),'guardianAddress',coalesce(p.guardian_address,''),'registeredOn',coalesce(p.registered_on::text,''),'updatedAt',p.updated_at),
 'attitudes',jsonb_build_object('studentId',p_student,'month',to_char(p_month,'YYYY-MM'),'version',coalesce(a.version,0),'scaleVersion',coalesce(a.scale_version,'draft-abcd-v1'),'kerajinan',coalesce(a.kerajinan,''),'kesopanan',coalesce(a.kesopanan,''),'kedisiplinan',coalesce(a.kedisiplinan,''),'tanggungJawab',coalesce(a.tanggung_jawab,''),'toleransi',coalesce(a.toleransi,''),'komunikasi',coalesce(a.komunikasi,''),'updatedAt',a.updated_at),
 'counselor',case when c.id is null then 'null'::jsonb else jsonb_build_object('id',c.id,'behaviorDescription',c.behavior_description,'followUpPlan',c.follow_up_plan,'status',c.status,'version',c.version,'verifiedAt',c.verified_at) end,
 'activities',v_entries,'activityTruncated',false,'journalEntryCounts',v_counts,'journalEntryCount',v_count);
 v_meta:=m143_archive_private.expected_metadata(v_snapshot);
 if v_meta->>'success' is distinct from 'true' then raise exception 'M143_ARCHIVE_METADATA';end if;
 v_snapshot:=v_snapshot||jsonb_build_object('missing',v_meta->'missing','warnings',v_meta->'warnings');
 if octet_length(v_snapshot::text)>900000 then return jsonb_build_object('success',false,'code','SNAPSHOT_TOO_LARGE');end if;
 return v_snapshot;
end;$fn$;

create function m143_archive_private.archive_access(p_digest text,p_action text,p_student uuid,p_month date,p_archive uuid,p_format text,p_cursor_at timestamptz,p_cursor_id uuid,p_request text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid;v_open boolean;v_gate bigint;v_epoch bigint;v_snapshot jsonb;v_hash text;v_row public.student_report_draft_archives%rowtype;v_outcome text;v_meta jsonb;v_rows jsonb;v_last jsonb;v_count integer;
 denied jsonb:=jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('create','detail','export','list','preview') or p_student is null or p_month is null or p_month<>date_trunc('month',p_month)::date or p_month<'1900-01-01' or p_month>'9999-12-01'
 or ((p_action in ('detail','export')) is distinct from (p_archive is not null))
 or (p_action='export' and (p_format is null or p_format not in ('pdf','xlsx'))) or (p_action<>'export' and p_format is not null)
 or (p_action in ('create','export') and (p_request is null or p_request !~ '^[A-Za-z0-9._-]{8,80}$')) or (p_action in ('detail','list','preview') and p_request is not null)
 or ((p_cursor_at is null) is distinct from (p_cursor_id is null)) or (p_action<>'list' and p_cursor_id is not null)
 then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 select t.staff_id into actor from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id join public.m049_staff_student_scopes g on g.staff_id=t.staff_id and g.student_id=p_student
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp() and s.active and s.role='academic_admin' and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch and g.grant_kind='manage'
 for share of t,s,g;
 if actor is null then return denied;end if;
 if p_action in ('create','export') then
  select writes_open into v_open from m136_maintenance_private.archive_write_control where singleton for share;
  if v_open is distinct from true then return jsonb_build_object('success',false,'code','ARCHIVE_BLOCKED');end if;
 end if;
 if p_action in ('create','preview') then
  select revision into v_epoch from public.m082_master_epoch where id=1 for share;
  if v_epoch is null then raise exception 'M143_MASTER_EPOCH_MISSING';end if;
  select revision into v_gate from public.m059_student_write_gates where student_id=p_student for share;
  if v_gate is null then return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
  if not exists(select 1 from public.m047_staff_sessions where session_digest=p_digest and expires_at>clock_timestamp()) then return denied;end if;
  v_snapshot:=m143_archive_private.materialize(p_student,p_month);
  if v_snapshot is null then return denied;end if;
  if v_snapshot->>'success'='false' then return v_snapshot;end if;
  if p_action='preview' then return jsonb_build_object('success',true,'preview',v_snapshot);end if;
  v_hash:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_snapshot::text,'UTF8')),'hex');
  insert into public.student_report_draft_archives(student_id,report_month,snapshot_hash,snapshot_data,status,digest_scheme)
   values(p_student,p_month,v_hash,v_snapshot,'draft','pg-jsonb-v1') on conflict(student_id,report_month,snapshot_hash) do nothing returning * into v_row;
  if v_row.id is null then
   select * into v_row from public.student_report_draft_archives where student_id=p_student and report_month=p_month and snapshot_hash=v_hash;
   if not found or v_row.snapshot_data is distinct from v_snapshot or v_row.digest_scheme<>'pg-jsonb-v1' or v_row.status<>'draft' then raise exception 'M143_ARCHIVE_COLLISION' using errcode='23505';end if;
   v_outcome:='reused';
  else v_outcome:='created';end if;
  insert into m042_audit_prototype.academic_action_events(actor_id,request_id,login_ref,action,outcome,target_type,target_id)
   values(actor,p_request,substring(p_digest,1,24),'draft_snapshot_create',case when v_outcome='created' then 'success' else 'reused' end,'draft_archive',v_row.id);
 elsif p_action='list' then
  select count(*)::integer,coalesce(jsonb_agg(q.meta order by q.created_at desc,q.id desc),'[]'::jsonb) into v_count,v_rows from (
   select id,created_at,jsonb_build_object('id',id,'studentId',student_id,'month',to_char(report_month,'YYYY-MM'),'status',status,'hash',snapshot_hash,'digestScheme',digest_scheme,'createdAt',created_at) meta
   from public.student_report_draft_archives where student_id=p_student and report_month=p_month and (p_cursor_at is null or (created_at,id)<(p_cursor_at,p_cursor_id)) order by created_at desc,id desc limit 21
  ) q;
  if v_count>20 then v_rows:=v_rows-20;v_last:=v_rows->19;end if;
  return jsonb_build_object('success',true,'archives',v_rows,'hasMore',v_count>20,'nextCursor',case when v_count>20 then jsonb_build_object('createdAt',v_last->'createdAt','id',v_last->'id') else null end);
 else
  select * into v_row from public.student_report_draft_archives where id=p_archive and student_id=p_student and report_month=p_month;
  if not found then return denied;end if;
  -- Legacy content is a scoped server-only envelope. Node MUST verify its original canonical hash before any browser response or render.
  if v_row.status<>'draft' or (v_row.digest_scheme='pg-jsonb-v1' and v_row.snapshot_hash is distinct from pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_row.snapshot_data::text,'UTF8')),'hex'))
   or v_row.snapshot_data->>'reportType' is distinct from 'internal_preview' or v_row.snapshot_data->'finalized' is distinct from 'false'::jsonb or v_row.snapshot_data->'issuable' is distinct from 'false'::jsonb or v_row.snapshot_data->'activityTruncated' is distinct from 'false'::jsonb
   or v_row.snapshot_data#>>'{student,id}' is distinct from p_student::text or v_row.snapshot_data->>'month' is distinct from to_char(p_month,'YYYY-MM')
  then return jsonb_build_object('success',false,'code','ARCHIVE_INTEGRITY_DENIED');end if;
  if not exists(select 1 from public.m047_staff_sessions where session_digest=p_digest and expires_at>clock_timestamp()) then return denied;end if;
  if p_action='export' then
   -- Audit the authorized export receipt, not delivery of bytes to the browser.
   insert into m042_audit_prototype.academic_action_events(actor_id,request_id,login_ref,action,outcome,target_type,target_id,format)
    values(actor,p_request,substring(p_digest,1,24),'draft_export','success','draft_archive',v_row.id,p_format);
  end if;
 end if;
 v_meta:=jsonb_build_object('id',v_row.id,'studentId',v_row.student_id,'month',to_char(v_row.report_month,'YYYY-MM'),'status',v_row.status,'hash',v_row.snapshot_hash,'digestScheme',v_row.digest_scheme,'createdAt',v_row.created_at);
 if p_action='create' then return jsonb_build_object('success',true,'archive',v_meta,'outcome',v_outcome);end if;
 return jsonb_build_object('success',true,'archive',v_meta||jsonb_build_object('snapshot',v_row.snapshot_data),'digestInput',case when v_row.digest_scheme='pg-jsonb-v1' then v_row.snapshot_data::text else null end);
end;$fn$;

reset role;
revoke all on function m143_archive_private.expected_metadata(jsonb),m143_archive_private.materialize(uuid,date) from public,anon,authenticated,service_role;
create function public.m143_archive_access(p_digest text,p_action text,p_student uuid,p_month date,p_archive uuid,p_format text,p_cursor_at timestamptz,p_cursor_id uuid,p_request text)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_archive_private.archive_access(p_digest,p_action,p_student,p_month,p_archive,p_format,p_cursor_at,p_cursor_id,p_request);
$fn$;
revoke all on function public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text),m143_archive_private.archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.m143_archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text),m143_archive_private.archive_access(text,text,uuid,date,uuid,text,timestamptz,uuid,text) to service_role;
revoke create on schema m143_archive_private from m143_archive_owner;
