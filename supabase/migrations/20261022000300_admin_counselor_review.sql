-- M-003: academic admin reviews submitted counselor reports atomically.
-- API MUST verify the existing academic-admin HttpOnly session first.
-- The database cannot independently identify a human because legacy admin login
-- currently uses one shared password. "academic_admin" is a role label, not a name.
begin;

create or replace function public.admin_review_counselor_report(
  p_report_id uuid,
  p_action text,
  p_expected_version integer,
  p_revision_note text default ''
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_report public.counselor_reports%rowtype;
  v_note text;
begin
  if p_report_id is null or p_expected_version is null or p_expected_version < 1
     or p_action not in ('verify', 'request_revision') then
    return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;

  v_note := btrim(coalesce(p_revision_note,''));
  if char_length(v_note) > 2000 then
    return jsonb_build_object('success',false,'code','REVISION_NOTE_TOO_LONG');
  end if;
  if p_action = 'request_revision' and v_note = '' then
    return jsonb_build_object('success',false,'code','REVISION_NOTE_REQUIRED');
  end if;

  select * into v_report
  from public.counselor_reports
  where id = p_report_id
  for update;

  if not found then
    return jsonb_build_object('success',false,'code','REPORT_NOT_FOUND');
  end if;
  if v_report.version <> p_expected_version then
    return jsonb_build_object('success',false,'code','VERSION_CONFLICT','version',v_report.version);
  end if;
  if v_report.status <> 'submitted' then
    return jsonb_build_object('success',false,'code','REPORT_NOT_SUBMITTED');
  end if;
  if p_action = 'verify' then
    update public.counselor_reports set
      status = 'verified',
      verified_at = now(),
      verified_by = 'academic_admin',
      revision_note = '',
      version = version + 1,
      updated_at = now()
    where id = v_report.id
    returning * into v_report;
  else
    update public.counselor_reports set
      status = 'revision_requested',
      revision_note = v_note,
      verified_at = null,
      verified_by = null,
      version = version + 1,
      updated_at = now()
    where id = v_report.id
    returning * into v_report;
  end if;

  insert into public.counselor_report_events (
    report_id, actor_role, actor_teacher_id, action, report_version
  ) values (
    v_report.id, 'academic_admin', null,
    case when p_action='verify' then 'verified' else 'revision_requested' end,
    v_report.version
  );

  return jsonb_build_object(
    'success',true,'data',jsonb_build_object(
      'id',v_report.id,
      'status',v_report.status,
      'version',v_report.version,
      'revisionNote',v_report.revision_note,
      'verifiedAt',v_report.verified_at,
      'updatedAt',v_report.updated_at
    )
  );
end;
$$;

revoke all on function public.admin_review_counselor_report(uuid,text,integer,text)
  from public, anon, authenticated;
grant execute on function public.admin_review_counselor_report(uuid,text,integer,text)
  to service_role;
commit;
