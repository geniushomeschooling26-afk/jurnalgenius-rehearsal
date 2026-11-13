-- M-004 additive private student academic data for monthly parent reports.
-- Do not modify teachers' journal/IFP data or public students payload.
begin;

create table if not exists public.student_academic_profiles (
  student_id uuid primary key references public.students(id) on delete restrict,
  nis text,
  class_name text,
  birth_place text,
  birth_date date,
  program text,
  guardian_name text,
  guardian_phone text,
  guardian_address text,
  registered_on date,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  constraint academic_nis_length check (nis is null or char_length(nis) <= 40),
  constraint academic_class_length check (class_name is null or char_length(class_name) <= 60),
  constraint academic_birth_place_length check (birth_place is null or char_length(birth_place) <= 100),
  constraint academic_program_length check (program is null or char_length(program) <= 120),
  constraint academic_guardian_name_length check (guardian_name is null or char_length(guardian_name) <= 160),
  constraint academic_guardian_phone_length check (guardian_phone is null or char_length(guardian_phone) <= 40),
  constraint academic_address_length check (guardian_address is null or char_length(guardian_address) <= 1500)
);

create table if not exists public.student_monthly_attitudes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  report_month date not null,
  kerajinan text,
  kesopanan text,
  kedisiplinan text,
  tanggung_jawab text,
  toleransi text,
  komunikasi text,
  scale_version text not null default 'draft-abcd-v1',
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  constraint attitude_month_first_day check (report_month = date_trunc('month',report_month)::date),
  constraint attitude_month_unique unique (student_id,report_month),
  constraint attitude_scale_length check (char_length(scale_version) between 1 and 80),
  constraint attitude_kerajinan check (kerajinan is null or kerajinan in ('A','B','C','D')),
  constraint attitude_kesopanan check (kesopanan is null or kesopanan in ('A','B','C','D')),
  constraint attitude_kedisiplinan check (kedisiplinan is null or kedisiplinan in ('A','B','C','D')),
  constraint attitude_tanggung_jawab check (tanggung_jawab is null or tanggung_jawab in ('A','B','C','D')),
  constraint attitude_toleransi check (toleransi is null or toleransi in ('A','B','C','D')),
  constraint attitude_komunikasi check (komunikasi is null or komunikasi in ('A','B','C','D'))
);

create index if not exists idx_student_monthly_attitudes_month
  on public.student_monthly_attitudes(report_month,student_id);

alter table public.student_academic_profiles enable row level security;
alter table public.student_monthly_attitudes enable row level security;
revoke all on table public.student_academic_profiles, public.student_monthly_attitudes
  from public, anon, authenticated;
grant select, insert, update on table public.student_academic_profiles, public.student_monthly_attitudes
  to service_role;

-- The server validates a named admin session before calling either RPC.
-- Conflict-safe writes guarantee a stale browser never overwrites newer data.
create or replace function public.admin_save_student_academic_profile(
  p_student_id uuid, p_expected_version integer, p_data jsonb
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp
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

create or replace function public.admin_save_monthly_attitudes(
  p_student_id uuid, p_month date, p_expected_version integer, p_grades jsonb
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp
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

revoke all on function public.admin_save_student_academic_profile(uuid,integer,jsonb)
  from public,anon,authenticated;
grant execute on function public.admin_save_student_academic_profile(uuid,integer,jsonb)
  to service_role;
revoke all on function public.admin_save_monthly_attitudes(uuid,date,integer,jsonb)
  from public,anon,authenticated;
grant execute on function public.admin_save_monthly_attitudes(uuid,date,integer,jsonb)
  to service_role;
commit;
