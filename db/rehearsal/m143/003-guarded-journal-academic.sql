-- M-143C1 REVIEW CANDIDATE ONLY. Apply after A+B in disposable transaction.
-- Journal and academic sources only; archive remains frozen. No synthetic enrollment.
create table public.m101_academic_write_audits (
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  student_id uuid not null references public.students(id),
  kind text not null check(kind in ('profile','attitudes')),
  report_month date,
  version_after integer not null check(version_after>=1),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m101_academic_write_audits enable row level security;
revoke all on public.m101_academic_write_audits
  from public,anon,authenticated,service_role;
grant select on public.m101_academic_write_audits to service_role;

create role m143_academic_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_academic_private;
revoke all on schema m143_academic_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_academic_private to m143_academic_owner;
grant usage on schema m143_academic_private to service_role;
grant usage on schema public,m042_audit_prototype to m143_academic_owner;
grant select on public.m047_staff_sessions to m143_academic_owner;
grant update(revoked_at) on public.m047_staff_sessions to m143_academic_owner;
create policy m143c_acad_0_read on public.m047_staff_sessions for select to m143_academic_owner using(true);
create policy m143c_acad_0_lock on public.m047_staff_sessions for update to m143_academic_owner using(true) with check(false);
grant select on m042_audit_prototype.staff_identities to m143_academic_owner;
grant update(active) on m042_audit_prototype.staff_identities to m143_academic_owner;
create policy m143c_acad_1_read on m042_audit_prototype.staff_identities for select to m143_academic_owner using(true);
create policy m143c_acad_1_lock on m042_audit_prototype.staff_identities for update to m143_academic_owner using(true) with check(false);
grant select on public.m049_staff_student_scopes to m143_academic_owner;
grant update(grant_kind) on public.m049_staff_student_scopes to m143_academic_owner;
create policy m143c_acad_2_read on public.m049_staff_student_scopes for select to m143_academic_owner using(true);
create policy m143c_acad_2_lock on public.m049_staff_student_scopes for update to m143_academic_owner using(true) with check(false);
grant select on public.m082_master_epoch to m143_academic_owner;
grant update(revision) on public.m082_master_epoch to m143_academic_owner;
create policy m143c_acad_3_read on public.m082_master_epoch for select to m143_academic_owner using(true);
create policy m143c_acad_3_lock on public.m082_master_epoch for update to m143_academic_owner using(true) with check(false);
grant select on public.students to m143_academic_owner;
grant update(is_active) on public.students to m143_academic_owner;
create policy m143c_acad_4_read on public.students for select to m143_academic_owner using(true);
create policy m143c_acad_4_lock on public.students for update to m143_academic_owner using(true) with check(false);
grant select on public.m059_student_write_gates to m143_academic_owner;
grant update(revision,updated_at) on public.m059_student_write_gates to m143_academic_owner;
create policy m143c_acad_gate_read on public.m059_student_write_gates for select to m143_academic_owner using(true);
create policy m143c_acad_gate_write on public.m059_student_write_gates for update to m143_academic_owner using(true) with check(true);


grant select on public.student_academic_profiles to m143_academic_owner;
grant insert(student_id,nis,class_name,birth_place,birth_date,program,guardian_name,guardian_phone,guardian_address,registered_on) on public.student_academic_profiles to m143_academic_owner;
create policy m143c_profile_read on public.student_academic_profiles for select to m143_academic_owner using(true);
create policy m143c_profile_insert on public.student_academic_profiles for insert to m143_academic_owner with check(true);
grant update(nis,class_name,birth_place,birth_date,program,guardian_name,guardian_phone,guardian_address,registered_on,version,updated_at) on public.student_academic_profiles to m143_academic_owner;
create policy m143c_profile_update on public.student_academic_profiles for update to m143_academic_owner using(true) with check(true);



grant select on public.student_monthly_attitudes to m143_academic_owner;
grant insert(student_id,report_month,kerajinan,kesopanan,kedisiplinan,tanggung_jawab,toleransi,komunikasi) on public.student_monthly_attitudes to m143_academic_owner;
create policy m143c_attitudes_read on public.student_monthly_attitudes for select to m143_academic_owner using(true);
create policy m143c_attitudes_insert on public.student_monthly_attitudes for insert to m143_academic_owner with check(true);
grant update(kerajinan,kesopanan,kedisiplinan,tanggung_jawab,toleransi,komunikasi,version,updated_at) on public.student_monthly_attitudes to m143_academic_owner;
create policy m143c_attitudes_update on public.student_monthly_attitudes for update to m143_academic_owner using(true) with check(true);



grant insert(request_id,actor_id,student_id,kind,report_month,version_after) on public.m101_academic_write_audits to m143_academic_owner;
create policy m143c_acad_audit_append on public.m101_academic_write_audits for insert to m143_academic_owner with check(true);


set local role m143_academic_owner;

create function m143_academic_private.admin_save_student_academic_profile(
  p_student_id uuid, p_expected_version integer, p_data jsonb
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $$
declare
 v_row public.student_academic_profiles%rowtype;
 v_fields text[] := array['nis','className','birthPlace','birthDate','program',
   'guardianName','guardianPhone','guardianAddress','registeredOn'];
 v_field text;
 v_nis text;
 v_class text;
 v_place text;
 v_birth date;
 v_program text;
 v_guardian text;
 v_phone text;
 v_address text;
 v_reg date;
begin
 if p_student_id is null or p_expected_version is null or p_expected_version < 0
    or p_data is null or jsonb_typeof(p_data)<>'object' then
   return jsonb_build_object('success',false,'code','INVALID_INPUT');
 end if;
 if not exists(select 1 from public.students where id=p_student_id) then
   return jsonb_build_object('success',false,'code','STUDENT_NOT_FOUND');
 end if;
 for v_field in select jsonb_object_keys(p_data)
 loop
   if not (v_field = any(v_fields)) then
     return jsonb_build_object('success',false,'code','INVALID_INPUT');
   end if;
 end loop;
 if array_length(v_fields,1)<> (select count(*) from jsonb_object_keys(p_data)) then
   return jsonb_build_object('success',false,'code','INVALID_INPUT');
 end if;
 begin
   v_nis:=nullif(btrim(p_data->>'nis'),'');
   v_class:=nullif(btrim(p_data->>'className'),'');
   v_place:=nullif(btrim(p_data->>'birthPlace'),'');
   v_birth:=nullif(p_data->>'birthDate','')::date;
   v_program:=nullif(btrim(p_data->>'program'),'');
   v_guardian:=nullif(btrim(p_data->>'guardianName'),'');
   v_phone:=nullif(btrim(p_data->>'guardianPhone'),'');
   v_address:=nullif(btrim(p_data->>'guardianAddress'),'');
   v_reg:=nullif(p_data->>'registeredOn','')::date;
 exception when others then
   return jsonb_build_object('success',false,'code','INVALID_INPUT');
 end;
 if coalesce(char_length(v_nis),0)>40 or coalesce(char_length(v_class),0)>60
   or coalesce(char_length(v_place),0)>100 or coalesce(char_length(v_program),0)>120
   or coalesce(char_length(v_guardian),0)>160 or coalesce(char_length(v_phone),0)>40
   or coalesce(char_length(v_address),0)>1500 then
   return jsonb_build_object('success',false,'code','FIELD_TOO_LONG');
 end if;
 if p_expected_version=0 then
   insert into public.student_academic_profiles(
     student_id,nis,class_name,birth_place,birth_date,program,guardian_name,
     guardian_phone,guardian_address,registered_on
   ) values (
     p_student_id,v_nis,v_class,v_place,v_birth,v_program,v_guardian,
     v_phone,v_address,v_reg
   ) on conflict(student_id) do nothing returning * into v_row;
 else
   update public.student_academic_profiles set
     nis=v_nis,class_name=v_class,birth_place=v_place,birth_date=v_birth,
     program=v_program,guardian_name=v_guardian,guardian_phone=v_phone,
     guardian_address=v_address,registered_on=v_reg,
     version=version+1,updated_at=now()
   where student_id=p_student_id and version=p_expected_version
   returning * into v_row;
 end if;
 if v_row.student_id is null then
   return jsonb_build_object('success',false,'code','VERSION_CONFLICT');
 end if;
 return jsonb_build_object('success',true,'version',v_row.version);
end;
$$;

create function m143_academic_private.admin_save_monthly_attitudes(
  p_student_id uuid, p_month date, p_expected_version integer, p_grades jsonb
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $$
declare
 v_row public.student_monthly_attitudes%rowtype;
 v_field text;
 v_keys text[]:=array['kerajinan','kesopanan','kedisiplinan',
   'tanggungJawab','toleransi','komunikasi'];
 v_a text;
 v_b text;
 v_c text;
 v_d text;
 v_e text;
 v_f text;
begin
 if p_student_id is null or p_month is null or p_month<>date_trunc('month',p_month)::date
    or p_expected_version is null or p_expected_version<0
    or p_grades is null or jsonb_typeof(p_grades)<>'object'
    or not exists(select 1 from public.students where id=p_student_id) then
   return jsonb_build_object('success',false,'code','INVALID_INPUT');
 end if;
 for v_field in select jsonb_object_keys(p_grades)
 loop
   if not(v_field=any(v_keys)) then
     return jsonb_build_object('success',false,'code','INVALID_INPUT');
   end if;
 end loop;
 if array_length(v_keys,1)<>(select count(*) from jsonb_object_keys(p_grades)) then
   return jsonb_build_object('success',false,'code','INVALID_INPUT');
 end if;
 v_a:=nullif(btrim(p_grades->>'kerajinan'),'');
 v_b:=nullif(btrim(p_grades->>'kesopanan'),'');
 v_c:=nullif(btrim(p_grades->>'kedisiplinan'),'');
 v_d:=nullif(btrim(p_grades->>'tanggungJawab'),'');
 v_e:=nullif(btrim(p_grades->>'toleransi'),'');
 v_f:=nullif(btrim(p_grades->>'komunikasi'),'');
 if (v_a is not null and v_a not in('A','B','C','D'))
 or (v_b is not null and v_b not in('A','B','C','D'))
 or (v_c is not null and v_c not in('A','B','C','D'))
 or (v_d is not null and v_d not in('A','B','C','D'))
 or (v_e is not null and v_e not in('A','B','C','D'))
 or (v_f is not null and v_f not in('A','B','C','D')) then
   return jsonb_build_object('success',false,'code','INVALID_GRADE');
 end if;
 if p_expected_version=0 then
   insert into public.student_monthly_attitudes(
     student_id,report_month,kerajinan,kesopanan,kedisiplinan,
     tanggung_jawab,toleransi,komunikasi
   ) values (p_student_id,p_month,v_a,v_b,v_c,v_d,v_e,v_f)
   on conflict(student_id,report_month) do nothing returning * into v_row;
 else
   update public.student_monthly_attitudes set
     kerajinan=v_a,kesopanan=v_b,kedisiplinan=v_c,tanggung_jawab=v_d,
     toleransi=v_e,komunikasi=v_f,version=version+1,updated_at=now()
   where student_id=p_student_id and report_month=p_month and version=p_expected_version
   returning * into v_row;
 end if;
 if v_row.id is null then
   return jsonb_build_object('success',false,'code','VERSION_CONFLICT');
 end if;
 return jsonb_build_object('success',true,'version',v_row.version);
end;
$$;

create function m143_academic_private.academic_record(p_student uuid,p_kind text,p_month date) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare p public.student_academic_profiles%rowtype;a public.student_monthly_attitudes%rowtype;
begin
 if p_kind='profile' then
 select * into p from public.student_academic_profiles where student_id=p_student;
 return jsonb_build_object('studentId',p_student,'version',coalesce(p.version,0),'nis',coalesce(p.nis,''),'className',coalesce(p.class_name,''),'birthPlace',coalesce(p.birth_place,''),'birthDate',coalesce(p.birth_date::text,''),'program',coalesce(p.program,''),'guardianName',coalesce(p.guardian_name,''),'guardianPhone',coalesce(p.guardian_phone,''),'guardianAddress',coalesce(p.guardian_address,''),'registeredOn',coalesce(p.registered_on::text,''),'updatedAt',p.updated_at);
 else
 select * into a from public.student_monthly_attitudes where student_id=p_student and report_month=p_month;
 return jsonb_build_object('studentId',p_student,'month',to_char(p_month,'YYYY-MM'),'version',coalesce(a.version,0),'scaleVersion',coalesce(a.scale_version,'draft-abcd-v1'),'kerajinan',coalesce(a.kerajinan,''),'kesopanan',coalesce(a.kesopanan,''),'kedisiplinan',coalesce(a.kedisiplinan,''),'tanggungJawab',coalesce(a.tanggung_jawab,''),'toleransi',coalesce(a.toleransi,''),'komunikasi',coalesce(a.komunikasi,''),'updatedAt',a.updated_at);
 end if;
end;$fn$;
create function m143_academic_private.academic_read(p_digest text,p_student uuid,p_kind text,p_month date) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid;v_gate bigint;v_epoch bigint;
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_student is null or p_kind is null or p_kind not in ('profile','attitudes') or (p_kind='profile' and p_month is not null) or (p_kind='attitudes' and (p_month is null or p_month<>date_trunc('month',p_month)::date)) then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 select t.staff_id into actor from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id join public.m049_staff_student_scopes g on g.staff_id=t.staff_id and g.student_id=p_student
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp() and s.active and s.role='academic_admin' and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch and g.grant_kind='manage' for share of t,s,g;
 if actor is null then return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
 select revision into strict v_epoch from public.m082_master_epoch where id=1 for share;
 select revision into v_gate from public.m059_student_write_gates where student_id=p_student for share;
 if v_gate is null or not exists(select 1 from public.m047_staff_sessions where session_digest=p_digest and expires_at>clock_timestamp()) then return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
 return jsonb_build_object('success',true,'record',m143_academic_private.academic_record(p_student,p_kind,p_month),'gateRevision',v_gate);
end;$fn$;

create function m143_academic_private.m101_guarded_academic_write(
  p_session_digest text,p_student_id uuid,p_kind text,p_month date,
  p_expected_version integer,p_payload jsonb,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m101$
declare
  v_actor uuid;
  v_epoch bigint;
  v_gate bigint;
  v_result jsonb;
  v_version integer;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_kind is null or p_kind not in ('profile','attitudes')
    or p_expected_version is null or p_expected_version < 0
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>16000
    or (p_kind='profile' and p_month is not null)
    or (p_kind='attitudes' and (p_month is null
      or p_month<>date_trunc('month',p_month)::date))
  then return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g
    on g.staff_id=t.staff_id and g.student_id=p_student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');
  end if;
  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;
  select revision into v_gate from public.m059_student_write_gates where student_id=p_student_id for update;
  if not found then return jsonb_build_object('success',false,'code','STUDENT_GATE_MISSING');end if;
  if not exists(select 1 from public.students where id=p_student_id and is_active) then return jsonb_build_object('success',false,'code','STUDENT_INACTIVE_OR_MISSING');end if;
  if not exists(select 1 from public.m047_staff_sessions where session_digest=p_session_digest and expires_at>clock_timestamp()) then return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
  if exists(select 1 from jsonb_each(p_payload) e where jsonb_typeof(e.value) not in ('string','null')) then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
  if p_kind='profile' then
    v_result:=m143_academic_private.admin_save_student_academic_profile(
      p_student_id,p_expected_version,p_payload);
  else
    v_result:=m143_academic_private.admin_save_monthly_attitudes(
      p_student_id,p_month,p_expected_version,p_payload);
  end if;

  if v_result->'success' IS DISTINCT FROM 'true'::jsonb then
    return v_result; -- No gate revision or audit on invalid/CAS conflict.
  end if;
  v_version:=(v_result->>'version')::integer;
  update public.m059_student_write_gates
    set revision=revision+1,updated_at=clock_timestamp()
    where student_id=p_student_id
    returning revision into strict v_gate;
  insert into public.m101_academic_write_audits(
    request_id,actor_id,student_id,kind,report_month,version_after
  )values(p_request_id,v_actor,p_student_id,p_kind,p_month,v_version);

  return jsonb_build_object(
    'success',true,'studentId',p_student_id,'kind',p_kind,
    'month',p_month,'version',v_version,'gateRevision',v_gate,
    'masterEpoch',v_epoch,'actorId',v_actor,
    'record',m143_academic_private.academic_record(p_student_id,p_kind,p_month));
end;
$m101$;

reset role;

revoke all on function m143_academic_private.admin_save_student_academic_profile(uuid,integer,jsonb),m143_academic_private.admin_save_monthly_attitudes(uuid,date,integer,jsonb) from public,anon,authenticated,service_role;

create function public.m101_guarded_academic_write(p_session_digest text,p_student_id uuid,p_kind text,p_month date,p_expected_version integer,p_payload jsonb,p_request_id text) returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_academic_private.m101_guarded_academic_write(p_session_digest,p_student_id,p_kind,p_month,p_expected_version,p_payload,p_request_id);
$fn$;
revoke all on function public.m101_guarded_academic_write(text,uuid,text,date,integer,jsonb,text),m143_academic_private.m101_guarded_academic_write(text,uuid,text,date,integer,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.m101_guarded_academic_write(text,uuid,text,date,integer,jsonb,text),m143_academic_private.m101_guarded_academic_write(text,uuid,text,date,integer,jsonb,text) to service_role;


create table public.m104_journal_write_audits(
  request_id text primary key check(request_id ~ '^[A-Za-z0-9._-]{8,80}$'),
  actor_id uuid not null references m042_audit_prototype.staff_identities(id),
  journal_id uuid not null references public.journals(id),
  operation text not null check(operation in ('create','replace')),
  old_month date,
  new_month date not null,
  affected_students uuid[] not null check(cardinality(affected_students)>0),
  revision_after integer not null check(revision_after>=0),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.m104_journal_write_audits enable row level security;
revoke all on public.m104_journal_write_audits from
  public,anon,authenticated,service_role;
grant select on public.m104_journal_write_audits to service_role;

create role m143_journal_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create schema m143_journal_private;
revoke all on schema m143_journal_private from public,anon,authenticated,service_role;
grant usage,create on schema m143_journal_private to m143_journal_owner;
grant usage on schema m143_journal_private to service_role;
grant usage on schema public,m042_audit_prototype to m143_journal_owner;
grant select on public.m047_staff_sessions to m143_journal_owner;
grant update(revoked_at) on public.m047_staff_sessions to m143_journal_owner;
create policy m143c_journal_0_read on public.m047_staff_sessions for select to m143_journal_owner using(true);
create policy m143c_journal_0_lock on public.m047_staff_sessions for update to m143_journal_owner using(true) with check(false);
grant select on m042_audit_prototype.staff_identities to m143_journal_owner;
grant update(active) on m042_audit_prototype.staff_identities to m143_journal_owner;
create policy m143c_journal_1_read on m042_audit_prototype.staff_identities for select to m143_journal_owner using(true);
create policy m143c_journal_1_lock on m042_audit_prototype.staff_identities for update to m143_journal_owner using(true) with check(false);
grant select on public.m049_staff_student_scopes to m143_journal_owner;
grant update(grant_kind) on public.m049_staff_student_scopes to m143_journal_owner;
create policy m143c_journal_2_read on public.m049_staff_student_scopes for select to m143_journal_owner using(true);
create policy m143c_journal_2_lock on public.m049_staff_student_scopes for update to m143_journal_owner using(true) with check(false);
grant select on public.m082_master_epoch to m143_journal_owner;
grant update(revision) on public.m082_master_epoch to m143_journal_owner;
create policy m143c_journal_3_read on public.m082_master_epoch for select to m143_journal_owner using(true);
create policy m143c_journal_3_lock on public.m082_master_epoch for update to m143_journal_owner using(true) with check(false);
grant select on public.students to m143_journal_owner;
grant update(is_active) on public.students to m143_journal_owner;
create policy m143c_journal_4_read on public.students for select to m143_journal_owner using(true);
create policy m143c_journal_4_lock on public.students for update to m143_journal_owner using(true) with check(false);
grant select on public.m059_student_write_gates to m143_journal_owner;
grant update(revision,updated_at) on public.m059_student_write_gates to m143_journal_owner;
create policy m143c_journal_gate_read on public.m059_student_write_gates for select to m143_journal_owner using(true);
create policy m143c_journal_gate_write on public.m059_student_write_gates for update to m143_journal_owner using(true) with check(true);


grant select on public.teachers to m143_journal_owner;
create policy m143c_journal_teachers_read on public.teachers for select to m143_journal_owner using(true);

grant select on public.subjects to m143_journal_owner;
create policy m143c_journal_subjects_read on public.subjects for select to m143_journal_owner using(true);

grant select on public.journals to m143_journal_owner;
grant insert(session_key,teacher_id,subject_id,journal_date,material,sheet_sync_status,created_at,updated_at) on public.journals to m143_journal_owner;
create policy m143c_journal_read on public.journals for select to m143_journal_owner using(true);
create policy m143c_journal_insert on public.journals for insert to m143_journal_owner with check(true);
grant update(session_key,teacher_id,subject_id,journal_date,material,sheet_sync_status,sheet_synced_at,sheet_sync_error,sheet_sync_revision,updated_at) on public.journals to m143_journal_owner;
create policy m143c_journal_update on public.journals for update to m143_journal_owner using(true) with check(true);



grant select on public.journal_students to m143_journal_owner;
grant insert(journal_id,student_id,attendance,attendance_note,score,academic_note,attitude_note,created_at,updated_at) on public.journal_students to m143_journal_owner;
create policy m143c_members_read on public.journal_students for select to m143_journal_owner using(true);
create policy m143c_members_insert on public.journal_students for insert to m143_journal_owner with check(true);

grant delete on public.journal_students to m143_journal_owner;
create policy m143c_members_delete on public.journal_students for delete to m143_journal_owner using(true);


grant insert(request_id,actor_id,journal_id,operation,old_month,new_month,affected_students,revision_after) on public.m104_journal_write_audits to m143_journal_owner;
create policy m143c_journal_audit_append on public.m104_journal_write_audits for insert to m143_journal_owner with check(true);


grant insert(journal_id,session_key,action,revision,teacher_id,subject_id,journal_date,material,data_origin) on public.journal_audit_logs to m143_journal_owner;
create policy m143c_legacy_journal_audit_append on public.journal_audit_logs for insert to m143_journal_owner with check(true);


alter function public.record_journal_audit() security invoker;
alter function public.record_journal_audit() set search_path=pg_catalog,pg_temp;

set local role m143_journal_owner;

create function m143_journal_private.create_journal_from_payload(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_teacher_id uuid;
  v_subject_id uuid;
  v_journal_id uuid;
  v_student_id uuid;
  v_student jsonb;
  v_seen_student_ids uuid[] := array[]::uuid[];
  v_status text;
  v_score numeric(5,2);
  v_date date;
  v_student_count integer := 0;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_PAYLOAD', 'message', 'Payload jurnal tidak valid.'
    ));
  end if;

  if nullif(btrim(payload->>'sessionKey'), '') is null
     or nullif(btrim(payload->>'kakakPengajar'), '') is null
     or nullif(btrim(payload->>'mataPelajaran'), '') is null
     or nullif(btrim(payload->>'tanggal'), '') is null
     or nullif(btrim(payload->>'materiPelajaran'), '') is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data jurnal belum lengkap.'
    ));
  end if;

  if coalesce(jsonb_typeof(payload->'siswa'), '') <> 'array'
     or jsonb_array_length(payload->'siswa') = 0 then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data siswa jurnal belum lengkap.'
    ));
  end if;

  begin
    v_date := (payload->>'tanggal')::date;
  exception when others then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_DATE', 'message', 'Tanggal jurnal tidak valid.'
    ));
  end;

  select id into v_teacher_id
  from public.teachers
  where name = btrim(payload->>'kakakPengajar') and is_active = true
  limit 1;

  if v_teacher_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'TEACHER_NOT_FOUND', 'message', 'Akun pengajar tidak ditemukan di master data.'
    ));
  end if;

  select id into v_subject_id
  from public.subjects
  where name = btrim(payload->>'mataPelajaran') and is_active = true
  limit 1;

  if v_subject_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'SUBJECT_NOT_FOUND', 'message', 'Mata pelajaran tidak ditemukan di master data.'
    ));
  end if;
  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
      and is_active = true
    limit 1;

    if v_student_id is null then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'STUDENT_NOT_FOUND',
        'message', 'Siswa tidak ditemukan di master data.',
        'details', jsonb_build_object(
          'code', v_student->>'id',
          'category', v_student->>'kategori',
          'name', v_student->>'nama'
        )
      ));
    end if;

    if v_student_id = any(v_seen_student_ids) then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'DUPLICATE_STUDENT', 'message', 'Siswa yang sama muncul lebih dari sekali pada jurnal.'
      ));
    end if;
    v_seen_student_ids := array_append(v_seen_student_ids, v_student_id);

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    if v_status not in ('Hadir', 'Sakit', 'Izin', 'Alpa') then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'INVALID_ATTENDANCE', 'message', 'Status absensi siswa tidak valid.'
      ));
    end if;

    if v_status = 'Hadir' then
      if nullif(btrim(v_student->>'catatanAkademis'), '') is null
         or nullif(btrim(v_student->>'catatanSikap'), '') is null then
        return jsonb_build_object('success', false, 'error', jsonb_build_object(
          'code', 'REQUIRED_NOTES_MISSING', 'message', 'Catatan Akademis dan Catatan Sikap wajib untuk siswa Hadir.'
        ));
      end if;

      if nullif(btrim(v_student->>'nilai'), '') is not null then
        begin
          v_score := (v_student->>'nilai')::numeric;
        exception when others then
          return jsonb_build_object('success', false, 'error', jsonb_build_object(
            'code', 'INVALID_SCORE', 'message', 'Nilai siswa tidak valid.'
          ));
        end;
        if v_score < 0 or v_score > 100 then
          return jsonb_build_object('success', false, 'error', jsonb_build_object(
            'code', 'INVALID_SCORE', 'message', 'Nilai siswa harus berada pada rentang 0–100.'
          ));
        end if;
      end if;
    end if;
  end loop;

  insert into public.journals (
    session_key, teacher_id, subject_id, journal_date, material,
    sheet_sync_status, created_at, updated_at
  ) values (
    btrim(payload->>'sessionKey'), v_teacher_id, v_subject_id, v_date,
    btrim(payload->>'materiPelajaran'), 'pending', now(), now()
  )
  on conflict (session_key) do nothing
  returning id into v_journal_id;

  if v_journal_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'DUPLICATE_SESSION', 'message', 'Jurnal sesi ini sudah tersimpan.'
    ));
  end if;

  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
      and is_active = true
    limit 1;

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    v_score := null;
    if v_status = 'Hadir' and nullif(btrim(v_student->>'nilai'), '') is not null then
      v_score := (v_student->>'nilai')::numeric;
    end if;

    insert into public.journal_students (
      journal_id, student_id, attendance, attendance_note, score,
      academic_note, attitude_note, created_at, updated_at
    ) values (
      v_journal_id,
      v_student_id,
      v_status,
      case when v_status = 'Hadir' then null else nullif(btrim(v_student->>'keterangan'), '') end,
      v_score,
      case when v_status = 'Hadir' then nullif(btrim(v_student->>'catatanAkademis'), '') else null end,
      case when v_status = 'Hadir' then nullif(btrim(v_student->>'catatanSikap'), '') else null end,
      now(),
      now()
    );
    v_student_count := v_student_count + 1;
  end loop;

  return jsonb_build_object(
    'success', true,
    'data', jsonb_build_object(
      'journalId', v_journal_id,
      'sessionKey', btrim(payload->>'sessionKey'),
      'studentCount', v_student_count,
      'sheetSyncStatus', 'pending'
    )
  );
exception when others then
  raise;
end;
$$;
create function m143_journal_private.update_journal_from_payload(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_teacher_id uuid;
  v_subject_id uuid;
  v_journal_id uuid;
  v_conflict_id uuid;
  v_student_id uuid;
  v_student jsonb;
  v_seen_student_ids uuid[] := array[]::uuid[];
  v_status text;
  v_score numeric(5,2);
  v_date date;
  v_student_count integer := 0;
  v_original_key text;
  v_new_key text;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_PAYLOAD', 'message', 'Payload jurnal tidak valid.'
    ));
  end if;

  v_original_key := nullif(btrim(payload->>'originalSessionKey'), '');
  v_new_key := nullif(btrim(payload->>'sessionKey'), '');

  if v_original_key is null or v_new_key is null
     or nullif(btrim(payload->>'kakakPengajar'), '') is null
     or nullif(btrim(payload->>'mataPelajaran'), '') is null
     or nullif(btrim(payload->>'tanggal'), '') is null
     or nullif(btrim(payload->>'materiPelajaran'), '') is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data jurnal belum lengkap.'
    ));
  end if;

  if coalesce(jsonb_typeof(payload->'siswa'), '') <> 'array'
     or jsonb_array_length(payload->'siswa') = 0 then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'REQUIRED_FIELDS_MISSING', 'message', 'Data siswa jurnal belum lengkap.'
    ));
  end if;

  begin
    v_date := (payload->>'tanggal')::date;
  exception when others then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'INVALID_DATE', 'message', 'Tanggal jurnal tidak valid.'
    ));
  end;

  select id into v_teacher_id
  from public.teachers
  where name = btrim(payload->>'kakakPengajar') and is_active = true
  limit 1;

  if v_teacher_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'TEACHER_NOT_FOUND', 'message', 'Akun pengajar tidak ditemukan di master data.'
    ));
  end if;

  select id into v_subject_id
  from public.subjects
  where name = btrim(payload->>'mataPelajaran') and is_active = true
  limit 1;

  if v_subject_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'SUBJECT_NOT_FOUND', 'message', 'Mata pelajaran tidak ditemukan di master data.'
    ));
  end if;

  select id into v_journal_id
  from public.journals
  where session_key = v_original_key
  for update;

  if v_journal_id is null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'JOURNAL_NOT_FOUND', 'message', 'Jurnal belum tersedia di Supabase.'
    ));
  end if;

  select id into v_conflict_id
  from public.journals
  where session_key = v_new_key and id <> v_journal_id
  limit 1;

  if v_conflict_id is not null then
    return jsonb_build_object('success', false, 'error', jsonb_build_object(
      'code', 'DUPLICATE_SESSION', 'message', 'Jurnal sesi tujuan sudah tersimpan.'
    ));
  end if;
  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
      and is_active = true
    limit 1;

    if v_student_id is null then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'STUDENT_NOT_FOUND',
        'message', 'Siswa tidak ditemukan di master data.',
        'details', jsonb_build_object(
          'code', v_student->>'id',
          'category', v_student->>'kategori',
          'name', v_student->>'nama'
        )
      ));
    end if;

    if v_student_id = any(v_seen_student_ids) then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'DUPLICATE_STUDENT', 'message', 'Siswa yang sama muncul lebih dari sekali pada jurnal.'
      ));
    end if;
    v_seen_student_ids := array_append(v_seen_student_ids, v_student_id);

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    if v_status not in ('Hadir', 'Sakit', 'Izin', 'Alpa') then
      return jsonb_build_object('success', false, 'error', jsonb_build_object(
        'code', 'INVALID_ATTENDANCE', 'message', 'Status absensi siswa tidak valid.'
      ));
    end if;

    if v_status = 'Hadir' then
      if nullif(btrim(v_student->>'catatanAkademis'), '') is null
         or nullif(btrim(v_student->>'catatanSikap'), '') is null then
        return jsonb_build_object('success', false, 'error', jsonb_build_object(
          'code', 'REQUIRED_NOTES_MISSING', 'message', 'Catatan Akademis dan Catatan Sikap wajib untuk siswa Hadir.'
        ));
      end if;

      if nullif(btrim(v_student->>'nilai'), '') is not null then
        begin
          v_score := (v_student->>'nilai')::numeric;
        exception when others then
          return jsonb_build_object('success', false, 'error', jsonb_build_object(
            'code', 'INVALID_SCORE', 'message', 'Nilai siswa tidak valid.'
          ));
        end;
        if v_score < 0 or v_score > 100 then
          return jsonb_build_object('success', false, 'error', jsonb_build_object(
            'code', 'INVALID_SCORE', 'message', 'Nilai siswa harus berada pada rentang 0–100.'
          ));
        end if;
      end if;
    end if;
  end loop;

  update public.journals
  set session_key = v_new_key,
      teacher_id = v_teacher_id,
      subject_id = v_subject_id,
      journal_date = v_date,
      material = btrim(payload->>'materiPelajaran'),
      sheet_sync_status = 'pending',
      sheet_synced_at = null,
      sheet_sync_error = null,
      sheet_sync_revision = sheet_sync_revision + 1,
      updated_at = now()
  where id = v_journal_id;

  delete from public.journal_students
  where journal_id = v_journal_id;

  for v_student in select value from jsonb_array_elements(payload->'siswa') loop
    select id into v_student_id
    from public.students
    where code = btrim(v_student->>'id')
      and category = btrim(v_student->>'kategori')
      and is_active = true
    limit 1;

    v_status := btrim(coalesce(v_student->>'status', 'Hadir'));
    v_score := null;
    if v_status = 'Hadir' and nullif(btrim(v_student->>'nilai'), '') is not null then
      v_score := (v_student->>'nilai')::numeric;
    end if;

    insert into public.journal_students (
      journal_id, student_id, attendance, attendance_note, score,
      academic_note, attitude_note, created_at, updated_at
    ) values (
      v_journal_id,
      v_student_id,
      v_status,
      case when v_status = 'Hadir' then null else nullif(btrim(v_student->>'keterangan'), '') end,
      v_score,
      case when v_status = 'Hadir' then nullif(btrim(v_student->>'catatanAkademis'), '') else null end,
      case when v_status = 'Hadir' then nullif(btrim(v_student->>'catatanSikap'), '') else null end,
      now(),
      now()
    );
    v_student_count := v_student_count + 1;
  end loop;

  return jsonb_build_object(
    'success', true,
    'data', jsonb_build_object(
      'journalId', v_journal_id,
      'sessionKey', v_new_key,
      'originalSessionKey', v_original_key,
      'studentCount', v_student_count,
      'sheetSyncStatus', 'pending'
    )
  );
end;
$$;

create function m143_journal_private.m104_guarded_journal_write(
  p_session_digest text,p_operation text,p_payload jsonb,
  p_expected_revision integer,p_request_id text
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $m104$
declare
  v_actor uuid;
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
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
  for share of t,s;
  if v_actor is null then
    return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;

  select revision into strict v_epoch from public.m082_master_epoch
    where id=1 for share;
  select array_agg(k order by k) into v_keys
  from (select distinct unnest(array[v_original_key,v_new_key]) as k) q
  where k is not null;
  foreach v_key in array v_keys loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('m104:session:'||v_key,0));
  end loop;

  if p_operation='replace' then
    select j.id,j.journal_date,j.sheet_sync_revision
      into v_journal_id,v_old_date,v_current_revision
    from public.journals j where j.session_key=v_original_key for update;
    if v_journal_id is null then
      return jsonb_build_object('success',false,'code','JOURNAL_NOT_FOUND');end if;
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
  foreach v_student_id in array v_all_ids loop
    select true into v_grant from public.m049_staff_student_scopes g
      where g.staff_id=v_actor and g.student_id=v_student_id
        and g.grant_kind='manage' for share;
    if not found then
      return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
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
  if not exists(select 1 from public.m047_staff_sessions where session_digest=p_session_digest and expires_at>clock_timestamp()) then return jsonb_build_object('success',false,'code','STAFF_SCOPE_DENIED');end if;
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
  insert into public.m104_journal_write_audits(
    request_id,actor_id,journal_id,operation,old_month,new_month,
    affected_students,revision_after
  ) values(
    p_request_id,v_actor,v_journal_id,p_operation,v_old_month,v_new_month,
    v_all_ids,v_final_revision
  );
  return jsonb_build_object('success',true,'journalId',v_journal_id,
    'operation',p_operation,'revision',v_final_revision,
    'actorId',v_actor,'affectedStudents',v_all_ids,
    'oldMonth',v_old_month,'newMonth',v_new_month,'masterEpoch',v_epoch);
end;
$m104$;

reset role;

revoke all on function m143_journal_private.create_journal_from_payload(jsonb),m143_journal_private.update_journal_from_payload(jsonb) from public,anon,authenticated,service_role;

create function public.m104_guarded_journal_write(p_session_digest text,p_operation text,p_payload jsonb,p_expected_revision integer,p_request_id text) returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_journal_private.m104_guarded_journal_write(p_session_digest,p_operation,p_payload,p_expected_revision,p_request_id);
$fn$;
revoke all on function public.m104_guarded_journal_write(text,text,jsonb,integer,text),m143_journal_private.m104_guarded_journal_write(text,text,jsonb,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.m104_guarded_journal_write(text,text,jsonb,integer,text),m143_journal_private.m104_guarded_journal_write(text,text,jsonb,integer,text) to service_role;


-- Default closed per-source maintenance controls. Always statement triggers.
set local role m136_maintenance_owner;
create table m136_maintenance_private.source_write_control(source text primary key check(source in ('academic','journal')),writes_open boolean not null);
insert into m136_maintenance_private.source_write_control values('academic',false),('journal',false);
alter table m136_maintenance_private.source_write_control enable row level security;
revoke all on m136_maintenance_private.source_write_control from public,anon,authenticated,service_role;
create function m136_maintenance_private.enforce_source_write_barrier()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare v_open boolean;
begin
 select writes_open into v_open from m136_maintenance_private.source_write_control where source=tg_argv[0] for share;
 if v_open is distinct from true then raise exception 'M143C_SOURCE_WRITES_BLOCKED' using errcode='55000';end if;
 return null;
end;$fn$;
revoke all on function m136_maintenance_private.enforce_source_write_barrier() from public,anon,authenticated,service_role;
reset role;
create trigger m143c_source_write_barrier before insert or update or delete or truncate on public.student_academic_profiles for each statement execute function m136_maintenance_private.enforce_source_write_barrier('academic');
alter table public.student_academic_profiles enable always trigger m143c_source_write_barrier;
create trigger m143c_source_write_barrier before insert or update or delete or truncate on public.student_monthly_attitudes for each statement execute function m136_maintenance_private.enforce_source_write_barrier('academic');
alter table public.student_monthly_attitudes enable always trigger m143c_source_write_barrier;
create trigger m143c_source_write_barrier before insert or update or delete or truncate on public.journals for each statement execute function m136_maintenance_private.enforce_source_write_barrier('journal');
alter table public.journals enable always trigger m143c_source_write_barrier;
create trigger m143c_source_write_barrier before insert or update or delete or truncate on public.journal_students for each statement execute function m136_maintenance_private.enforce_source_write_barrier('journal');
alter table public.journal_students enable always trigger m143c_source_write_barrier;

revoke create on schema m143_academic_private from m143_academic_owner;
revoke create on schema m143_journal_private from m143_journal_owner;

-- Clean transport: no unscoped profile/attitude reads. Staff-only invoker.
revoke select on public.student_academic_profiles,public.student_monthly_attitudes from service_role;
create function public.m143_academic_read(p_digest text,p_student uuid,p_kind text,p_month date) returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m143_academic_private.academic_read(p_digest,p_student,p_kind,p_month);
$fn$;
revoke all on function m143_academic_private.academic_record(uuid,text,date),m143_academic_private.academic_read(text,uuid,text,date),public.m143_academic_read(text,uuid,text,date) from public,anon,authenticated,service_role;
grant execute on function m143_academic_private.academic_read(text,uuid,text,date),public.m143_academic_read(text,uuid,text,date) to service_role;
