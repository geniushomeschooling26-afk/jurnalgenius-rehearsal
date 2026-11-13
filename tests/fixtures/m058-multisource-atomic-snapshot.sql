-- M-058: CI-ONLY proof of a single DB transaction validating ALL school-shaped
-- parent-report sources and inserting the immutable draft archive together.
-- NOT A SUPABASE MIGRATION. NOT A PRODUCTION LOCK STRATEGY.
-- SHARE TABLE LOCKS block any writer/phantom anywhere in the school while
-- this transaction runs. This is deliberately unacceptable for Production.
begin;
create function public.m058_multisource_archive_candidate(
  p_student_id uuid,p_month date,p_hash text,p_snapshot jsonb
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_student public.students%rowtype;
  v_profile public.student_academic_profiles%rowtype;
  v_attitudes public.student_monthly_attitudes%rowtype;
  v_counselor public.counselor_reports%rowtype;
  v_source_activities jsonb;
  v_supplied_activities jsonb;
  v_counts jsonb;
  v_row_count integer;
  v_saved public.student_report_draft_archives%rowtype;
  v_created uuid;
  v_month_end date;
begin
  if p_student_id is null or p_month is null
    or p_month<>date_trunc('month',p_month)::date
    or p_hash is null or p_hash !~ '^[a-f0-9]{64}$'
    or p_snapshot is null or jsonb_typeof(p_snapshot)<>'object'
    or octet_length(p_snapshot::text)>900000
    or p_snapshot->'reportType' IS DISTINCT FROM '"internal_preview"'::jsonb
    or p_snapshot->'finalized' IS DISTINCT FROM 'false'::jsonb
    or p_snapshot->'issuable' IS DISTINCT FROM 'false'::jsonb
    or p_snapshot->'activityTruncated' IS DISTINCT FROM 'false'::jsonb
    or p_snapshot->'student'->>'id' IS DISTINCT FROM p_student_id::text
    or p_snapshot->>'month' IS DISTINCT FROM to_char(p_month,'YYYY-MM')
    or jsonb_typeof(p_snapshot->'profile') IS DISTINCT FROM 'object'
    or jsonb_typeof(p_snapshot->'attitudes') IS DISTINCT FROM 'object'
    or jsonb_typeof(p_snapshot->'activities') IS DISTINCT FROM 'array'
    or jsonb_typeof(p_snapshot->'journalEntryCounts') IS DISTINCT FROM 'object'
    or jsonb_typeof(p_snapshot->'missing') IS DISTINCT FROM 'array'
    or jsonb_typeof(p_snapshot->'warnings') IS DISTINCT FROM 'array'
    or not (p_snapshot ? 'counselor')
    or jsonb_typeof(p_snapshot->'journalEntryCount') IS DISTINCT FROM 'number'
    or jsonb_typeof(p_snapshot->'profile'->'version') IS DISTINCT FROM 'number'
    or jsonb_typeof(p_snapshot->'attitudes'->'version') IS DISTINCT FROM 'number'
    or jsonb_typeof(p_snapshot->'counselor') not in ('null','object')
    or (jsonb_typeof(p_snapshot->'counselor') = 'object'
      and jsonb_typeof(p_snapshot->'counselor'->'version') IS DISTINCT FROM 'number')
  then return jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');end if;

  -- M-065: shape-only restrictions; these are NOT provenance validation.
  -- Reject unknown snapshot fields and malformed metadata before source locks.
  -- M-073: parenthesize -> extraction before JSONB key removal; otherwise
  -- PostgreSQL binds '-' before '->' and tries to subtract array from text key.
  if (p_snapshot - array[
      'reportType','finalized','issuable','student','month','profile',
      'attitudes','counselor','activities','activityTruncated',
      'journalEntryCount','journalEntryCounts','missing','warnings'
    ]::text[]) <> '{}'::jsonb
    or ((p_snapshot->'profile') - array[
      'studentId','version','nis','className','birthPlace','birthDate',
      'program','guardianName','guardianPhone','guardianAddress',
      'registeredOn','updatedAt'
    ]::text[]) <> '{}'::jsonb
    or ((p_snapshot->'attitudes') - array[
      'studentId','month','version','scaleVersion','kerajinan',
      'kesopanan','kedisiplinan','tanggungJawab','toleransi',
      'komunikasi','updatedAt'
    ]::text[]) <> '{}'::jsonb
    or jsonb_array_length(p_snapshot->'missing') > 64
    or jsonb_array_length(p_snapshot->'warnings') > 64
    or exists (
      select 1 from jsonb_array_elements(p_snapshot->'missing') as m(value)
      where jsonb_typeof(m.value) IS DISTINCT FROM 'string'
        or length(m.value #>> '{}') > 500
    )
    or exists (
      select 1 from jsonb_array_elements(p_snapshot->'warnings') as w(value)
      where jsonb_typeof(w.value) IS DISTINCT FROM 'string'
        or length(w.value #>> '{}') > 500
    )
  then return jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');end if;
  if jsonb_typeof(p_snapshot->'counselor')='object'
    and ((p_snapshot->'counselor') - array[
      'id','behaviorDescription','followUpPlan','status','version','verifiedAt'
    ]::text[]) <> '{}'::jsonb
  then return jsonb_build_object('success',false,'code','INVALID_SNAPSHOT');end if;

  -- CI-only global locks protect against writes, deletes and PHANTOM INSERTS.
  -- Row-level locks alone do NOT prevent new journal_students from appearing.
  -- A future production design must coordinate all writer paths using
  -- scoped lock keys / audit clocks and serializable transaction retries.
  lock table public.students,public.student_academic_profiles,
    public.student_monthly_attitudes,public.counselor_reports,
    public.journals,public.journal_students,public.teachers,public.subjects
    in share mode;
  v_month_end=(p_month+interval '1 month')::date;

  select * into v_student from public.students where id=p_student_id;
  if not found then return jsonb_build_object('success',false,'code','STUDENT_MISSING');end if;
  if p_snapshot->'student' IS DISTINCT FROM jsonb_build_object(
    'id',v_student.id,'code',v_student.code,'name',v_student.name,
    'level',v_student.level,'category',v_student.category,
    'isActive',v_student.is_active)
  then return jsonb_build_object('success',false,'code','STUDENT_CHANGED');end if;

  select * into v_profile from public.student_academic_profiles
    where student_id=p_student_id;
  if p_snapshot->'profile'->>'studentId' IS DISTINCT FROM p_student_id::text
    or p_snapshot->'profile'->>'version'
      IS DISTINCT FROM coalesce(v_profile.version,0)::text
    or coalesce(p_snapshot->'profile'->>'nis','')
      <>coalesce(v_profile.nis,'')
    or coalesce(p_snapshot->'profile'->>'className','')
      <>coalesce(v_profile.class_name,'')
    or coalesce(p_snapshot->'profile'->>'birthPlace','')
      <>coalesce(v_profile.birth_place,'')
    or coalesce(p_snapshot->'profile'->>'birthDate','')
      <>coalesce(v_profile.birth_date::text,'')
    or coalesce(p_snapshot->'profile'->>'program','')
      <>coalesce(v_profile.program,'')
    or coalesce(p_snapshot->'profile'->>'guardianName','')
      <>coalesce(v_profile.guardian_name,'')
    or coalesce(p_snapshot->'profile'->>'guardianPhone','')
      <>coalesce(v_profile.guardian_phone,'')
    or coalesce(p_snapshot->'profile'->>'guardianAddress','')
      <>coalesce(v_profile.guardian_address,'')
    or coalesce(p_snapshot->'profile'->>'registeredOn','')
      <>coalesce(v_profile.registered_on::text,'')
  then return jsonb_build_object('success',false,'code','PROFILE_CHANGED');end if;

  select * into v_attitudes from public.student_monthly_attitudes
    where student_id=p_student_id and report_month=p_month;
  if p_snapshot->'attitudes'->>'studentId' IS DISTINCT FROM p_student_id::text
    or p_snapshot->'attitudes'->>'month'
      IS DISTINCT FROM to_char(p_month,'YYYY-MM')
    or p_snapshot->'attitudes'->>'version'
      IS DISTINCT FROM coalesce(v_attitudes.version,0)::text
    or coalesce(p_snapshot->'attitudes'->>'scaleVersion','draft-abcd-v1')
      <>coalesce(v_attitudes.scale_version,'draft-abcd-v1')
    or coalesce(p_snapshot->'attitudes'->>'kerajinan','')
      <>coalesce(v_attitudes.kerajinan,'')
    or coalesce(p_snapshot->'attitudes'->>'kesopanan','')
      <>coalesce(v_attitudes.kesopanan,'')
    or coalesce(p_snapshot->'attitudes'->>'kedisiplinan','')
      <>coalesce(v_attitudes.kedisiplinan,'')
    or coalesce(p_snapshot->'attitudes'->>'tanggungJawab','')
      <>coalesce(v_attitudes.tanggung_jawab,'')
    or coalesce(p_snapshot->'attitudes'->>'toleransi','')
      <>coalesce(v_attitudes.toleransi,'')
    or coalesce(p_snapshot->'attitudes'->>'komunikasi','')
      <>coalesce(v_attitudes.komunikasi,'')
  then return jsonb_build_object('success',false,'code','ATTITUDES_CHANGED');end if;

  select * into v_counselor from public.counselor_reports
    where student_id=p_student_id and report_month=p_month;
  if v_counselor.id is null or v_counselor.status not in ('submitted','verified') then
    if p_snapshot->'counselor' IS NOT NULL
      and p_snapshot->'counselor'<>'null'::jsonb
    then return jsonb_build_object('success',false,'code','COUNSELOR_CHANGED');end if;
  else
    if p_snapshot->'counselor'->>'id'
        IS DISTINCT FROM v_counselor.id::text
      or p_snapshot->'counselor'->>'status'
        IS DISTINCT FROM v_counselor.status
      or p_snapshot->'counselor'->>'version'
        IS DISTINCT FROM v_counselor.version::text
      or p_snapshot->'counselor'->>'behaviorDescription'
        IS DISTINCT FROM coalesce(v_counselor.behavior_description,'')
      or p_snapshot->'counselor'->>'followUpPlan'
        IS DISTINCT FROM coalesce(v_counselor.follow_up_plan,'')
    then return jsonb_build_object('success',false,'code','COUNSELOR_CHANGED');end if;
  end if;

  -- Compare a MULTISET, not journal order: the actual UI sorts by date and
  -- Indonesian subject collation; duplicate journal content is preserved.
  -- Include teacher/subject names and every visible journal/attendance field.
  select coalesce(jsonb_agg(x.entry order by x.entry::text),'[]'::jsonb),
    count(*)
  into v_source_activities,v_row_count
  from (
    select jsonb_build_object(
      'journalId',j.id,'date',j.journal_date,'session',null,
      'subject',sub.name,'teacher',t.name,'material',j.material,
      'attendance',js.attendance,
      'attendanceNote',coalesce(js.attendance_note,''),
      'score',js.score,
      'academicNote',coalesce(js.academic_note,''),
      'attitudeNote',coalesce(js.attitude_note,'')
    ) entry
    from public.journal_students js
    join public.journals j on j.id=js.journal_id
    join public.teachers t on t.id=j.teacher_id
    join public.subjects sub on sub.id=j.subject_id
    where js.student_id=p_student_id
      and j.journal_date>=p_month and j.journal_date<v_month_end
  ) x;
  if v_row_count>1000 then
    return jsonb_build_object('success',false,'code','TOO_MANY_ACTIVITIES');end if;
  select coalesce(jsonb_agg(x.value order by x.value::text),'[]'::jsonb)
  into v_supplied_activities
  from jsonb_array_elements(p_snapshot->'activities') as x(value);
  if v_source_activities IS DISTINCT FROM v_supplied_activities
    or p_snapshot->>'journalEntryCount' IS DISTINCT FROM v_row_count::text
  then return jsonb_build_object('success',false,'code','JOURNALS_CHANGED');end if;
  select jsonb_build_object(
    'Hadir',count(*) filter(where a.value->>'attendance'='Hadir'),
    'Sakit',count(*) filter(where a.value->>'attendance'='Sakit'),
    'Izin',count(*) filter(where a.value->>'attendance'='Izin'),
    'Alpa',count(*) filter(where a.value->>'attendance'='Alpa')
  ) into v_counts from jsonb_array_elements(v_source_activities) as a(value);
  if p_snapshot->'journalEntryCounts' IS DISTINCT FROM v_counts then
    return jsonb_build_object('success',false,'code','ATTENDANCE_CHANGED');end if;

  -- While all locks remain held, write the original immutable archive.
  insert into public.student_report_draft_archives
    (student_id,report_month,snapshot_hash,snapshot_data,status)
  values(p_student_id,p_month,p_hash,p_snapshot,'draft')
  on conflict(student_id,report_month,snapshot_hash) do nothing
  returning id into v_created;
  if v_created is null then
    select * into v_saved from public.student_report_draft_archives
    where student_id=p_student_id and report_month=p_month
      and snapshot_hash=p_hash;
    if not found or v_saved.snapshot_data<>p_snapshot
      or v_saved.status<>'draft'
    then raise exception 'M058_ARCHIVE_HASH_COLLISION_OR_TAMPER'
      using errcode='23505';end if;
    return jsonb_build_object('success',true,'status','reused',
      'id',v_saved.id,'snapshotHash',p_hash);
  end if;
  return jsonb_build_object('success',true,'status','created',
    'id',v_created,'snapshotHash',p_hash);
end;
$fn$;
revoke all on function public.m058_multisource_archive_candidate(
  uuid,date,text,jsonb) from public,anon,authenticated;
grant execute on function public.m058_multisource_archive_candidate(
  uuid,date,text,jsonb) to service_role;
commit;
