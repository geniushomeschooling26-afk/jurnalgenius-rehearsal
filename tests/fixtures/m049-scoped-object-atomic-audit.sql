-- M-049 CI-ONLY BOLA/IDOR + atomic action audit prototype.
-- Disposable PostgreSQL only. NOT a Supabase migration or live API.
begin;

create table public.m049_staff_student_scopes (
  staff_id uuid not null references m042_audit_prototype.staff_identities(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  grant_kind text not null check (grant_kind in ('read','manage')),
  primary key(staff_id,student_id)
);
create index m049_student_scopes_reverse_idx
  on public.m049_staff_student_scopes(student_id,staff_id);
alter table public.m049_staff_student_scopes enable row level security;
revoke all on public.m049_staff_student_scopes from public,anon,authenticated;
grant select,insert,update,delete on public.m049_staff_student_scopes to service_role;

-- This is a synthetic academic mutation target, NOT the school's profiles.
create table public.m049_synthetic_student_notes (
  student_id uuid primary key references public.students(id) on delete restrict,
  note text not null check (char_length(note) between 1 and 2000),
  revision integer not null default 1 check (revision>=1),
  changed_at timestamptz not null default clock_timestamp()
);
alter table public.m049_synthetic_student_notes enable row level security;
revoke all on public.m049_synthetic_student_notes from public,anon,authenticated;
grant select,insert,update on public.m049_synthetic_student_notes to service_role;

-- Resolve each concrete object to the authoritative student FK. Neither
-- the browser nor a separate ID parameter is trusted for this mapping.
create function public.m049_authorize_scoped_object(
  p_session_digest text,p_resource_type text,p_resource_id uuid,p_action text
) returns boolean language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_student uuid;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_resource_id is null or p_action is null
    or p_action not in ('read','write','export')
    or p_resource_type not in ('student','draft_archive','counselor_report')
  then return false; end if;

  if p_resource_type='student' then
    select s.id into v_student from public.students s where s.id=p_resource_id;
  elsif p_resource_type='draft_archive' then
    select d.student_id into v_student
    from public.student_report_draft_archives d where d.id=p_resource_id
      and d.status='draft';
  else
    select c.student_id into v_student from public.counselor_reports c
    where c.id=p_resource_id;
  end if;
  if v_student is null then return false; end if;

  return exists (
    select 1 from public.m047_staff_sessions t
    join m042_audit_prototype.staff_identities s on s.id=t.staff_id
    join public.m049_staff_student_scopes g on g.staff_id=s.id
      and g.student_id=v_student
    where t.session_digest=p_session_digest and t.revoked_at is null
      and t.expires_at>clock_timestamp()
      and s.active=true and s.role=t.issued_role
      and s.m047_auth_epoch=t.auth_epoch
      and (
        (p_action='read' and s.role in ('academic_admin','academic_auditor')
          and g.grant_kind in ('read','manage'))
        or (p_action in ('write','export') and s.role='academic_admin'
          and g.grant_kind='manage')
      )
  );
end;
$fn$;

-- Object-level read that never emits another student's fields, even when
-- callers swap the URL/query ID. NULL also covers nonexistent records.
create function public.m049_get_synthetic_student_note(
  p_session_digest text,p_student_id uuid
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_row jsonb;
begin
  if not public.m049_authorize_scoped_object(
      p_session_digest,'student',p_student_id,'read') then return null; end if;
  select jsonb_build_object('studentId',n.student_id,'note',n.note,
      'revision',n.revision) into v_row
  from public.m049_synthetic_student_notes n
  where n.student_id=p_student_id;
  return v_row;
end;
$fn$;

-- A single DB transaction authorizes the exact student, modifies a faked
-- academic note, and appends a real M-042-style event. If audit INSERT fails,
-- the note mutation ROLLS BACK (including version increment). FOR SHARE
-- serializes this mutation with role change, grant revocation, and logout.
-- Other production mutations have NOT been converted to this pattern.
create function public.m049_save_synthetic_student_note(
  p_session_digest text,p_student_id uuid,p_request_id text,p_note text
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,pg_temp
as $fn$
declare
  v_actor uuid;
  v_version integer;
  v_now timestamptz;
begin
  if p_session_digest is null or p_session_digest !~ '^[a-f0-9]{64}$'
    or p_student_id is null
    or p_request_id is null
    or p_request_id !~ '^[A-Za-z0-9._-]{8,80}$'
    or p_note is null or char_length(p_note) not between 1 and 2000
  then return null; end if;

  -- Lock active session, active staff identity, and the exact scoped grant.
  -- Any concurrent revocation/update must wait for commit/rollback.
  select t.staff_id into v_actor
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  join public.m049_staff_student_scopes g on g.staff_id=t.staff_id
    and g.student_id=p_student_id
  join public.students student on student.id=g.student_id
  where t.session_digest=p_session_digest
    and t.revoked_at is null and t.expires_at>clock_timestamp()
    and s.active=true and s.role='academic_admin'
    and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch
    and g.grant_kind='manage'
  for share of t,s,g;
  if v_actor is null then return null; end if;

  v_now:=clock_timestamp();
  insert into public.m049_synthetic_student_notes
    (student_id,note,revision,changed_at)
  values(p_student_id,p_note,1,v_now)
  on conflict(student_id) do update set
    note=excluded.note,revision=public.m049_synthetic_student_notes.revision+1,
    changed_at=excluded.changed_at
  returning revision into v_version;

  insert into m042_audit_prototype.academic_action_events
    (actor_id,request_id,login_ref,action,outcome,target_type,target_id)
  values(v_actor,p_request_id,substring(p_session_digest,1,24),
    'academic_profile_save','success','student_profile',p_student_id);

  return jsonb_build_object('studentId',p_student_id,'revision',v_version);
end;
$fn$;

revoke all on function public.m049_authorize_scoped_object(text,text,uuid,text)
  from public,anon,authenticated;
revoke all on function public.m049_get_synthetic_student_note(text,uuid)
  from public,anon,authenticated;
revoke all on function public.m049_save_synthetic_student_note(text,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.m049_authorize_scoped_object(text,text,uuid,text)
  to service_role;
grant execute on function public.m049_get_synthetic_student_note(text,uuid)
  to service_role;
grant execute on function public.m049_save_synthetic_student_note(text,uuid,text,text)
  to service_role;
-- Fixed synthetic CI fixtures: admin can manage A but NOT B;
-- auditor can read B but NOT A. These are illustrative approvals only.
insert into public.m049_staff_student_scopes (staff_id,student_id,grant_kind)
values
 ('47000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000071','manage'),
 ('47000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000072','read');

insert into public.m049_synthetic_student_notes(student_id,note)
values
 ('20000000-0000-4000-8000-000000000071','M049_TEST_ONLY_A'),
 ('20000000-0000-4000-8000-000000000072','M049_TEST_ONLY_B');

insert into public.student_report_draft_archives
 (id,student_id,report_month,snapshot_hash,snapshot_data,status)
values
 ('49000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000071','2026-08-01',repeat('a',64),
  '{"reportType":"internal_preview","finalized":false,"issuable":false,"student":{"id":"20000000-0000-4000-8000-000000000071","name":"Fiktif A"},"month":"2026-08","activityTruncated":false,"activities":[],"journalEntryCounts":{"Hadir":0,"Izin":0,"Sakit":0,"Alpa":0}}'::jsonb,'draft'),
 ('49000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000072','2026-08-01',repeat('b',64),
  '{"reportType":"internal_preview","finalized":false,"issuable":false,"student":{"id":"20000000-0000-4000-8000-000000000072","name":"Fiktif B"},"month":"2026-08","activityTruncated":false,"activities":[],"journalEntryCounts":{"Hadir":0,"Izin":0,"Sakit":0,"Alpa":0}}'::jsonb,'draft');

commit;
