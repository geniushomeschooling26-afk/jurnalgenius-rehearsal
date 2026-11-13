-- M-002: atomic counselor draft/save/submit with append-only audit events.
-- Call only through server API after verifying counselor HttpOnly session.
begin;

create or replace function public.counselor_write_report(
  p_actor_teacher_id uuid,
  p_action text,
  p_payload jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_report public.counselor_reports%rowtype;
  v_student_id uuid;
  v_month date;
  v_expected integer;
  v_description text;
  v_plan text;
  v_report_id uuid;
  v_action text;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
      or p_action not in ('create','edit','submit') then
    return jsonb_build_object('success',false,'code','INVALID_INPUT');
  end if;
  if not exists (select 1 from public.teachers where id=p_actor_teacher_id and is_active=true) then
    return jsonb_build_object('success',false,'code','COUNSELOR_INACTIVE');
  end if;

  if p_action = 'create' then
    begin
      v_student_id := (p_payload->>'studentId')::uuid;
      v_month := (p_payload->>'month')::date;
    exception when others then
      return jsonb_build_object('success',false,'code','INVALID_INPUT');
    end;
    if v_month is null or v_month <> date_trunc('month',v_month)::date
       or not exists (select 1 from public.students where id=v_student_id and is_active=true) then
      return jsonb_build_object('success',false,'code','INVALID_STUDENT_OR_MONTH');
    end if;
    v_description := btrim(coalesce(p_payload->>'behaviorDescription',''));
    v_plan := btrim(coalesce(p_payload->>'followUpPlan',''));
    if char_length(v_description)>4000 or char_length(v_plan)>4000 then
      return jsonb_build_object('success',false,'code','NOTES_TOO_LONG');
    end if;

    insert into public.counselor_reports (
      student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan
    ) values (v_student_id,p_actor_teacher_id,v_month,v_description,v_plan)
    on conflict (student_id,report_month) do nothing
    returning * into v_report;
    if v_report.id is null then
      return jsonb_build_object('success',false,'code','REPORT_ALREADY_EXISTS');
    end if;
    v_action := 'created';
  else
    begin
      v_report_id := (p_payload->>'reportId')::uuid;
      v_expected := (p_payload->>'expectedVersion')::integer;
    exception when others then
      return jsonb_build_object('success',false,'code','INVALID_INPUT');
    end;
    if v_report_id is null or v_expected is null or v_expected<1 then
      return jsonb_build_object('success',false,'code','INVALID_INPUT');
    end if;

    select * into v_report
    from public.counselor_reports
    where id=v_report_id and counselor_teacher_id=p_actor_teacher_id
    for update;
    if not found then
      return jsonb_build_object('success',false,'code','REPORT_NOT_FOUND');
    end if;
    if v_report.version<>v_expected then
      return jsonb_build_object('success',false,'code','VERSION_CONFLICT','version',v_report.version);
    end if;
    if v_report.status not in ('draft','revision_requested') then
      return jsonb_build_object('success',false,'code','REPORT_LOCKED');
    end if;

    if p_action='edit' then
      v_description := btrim(coalesce(p_payload->>'behaviorDescription',''));
      v_plan := btrim(coalesce(p_payload->>'followUpPlan',''));
      if char_length(v_description)>4000 or char_length(v_plan)>4000 then
        return jsonb_build_object('success',false,'code','NOTES_TOO_LONG');
      end if;
      update public.counselor_reports
      set behavior_description=v_description,
          follow_up_plan=v_plan,
          status='draft',
          revision_note='',
          version=version+1,
          updated_at=now()
      where id=v_report.id
      returning * into v_report;
      v_action := 'edited';
    else
      if length(btrim(v_report.behavior_description))=0
          or length(btrim(v_report.follow_up_plan))=0 then
        return jsonb_build_object('success',false,'code','REQUIRED_NOTES_MISSING');
      end if;
      update public.counselor_reports
      set status='submitted',version=version+1,updated_at=now()
      where id=v_report.id
      returning * into v_report;
      v_action := 'submitted';
    end if;
  end if;

  insert into public.counselor_report_events (
    report_id,actor_role,actor_teacher_id,action,report_version
  ) values (v_report.id,'counselor',p_actor_teacher_id,v_action,v_report.version);

  return jsonb_build_object('success',true,'data',jsonb_build_object(
    'id',v_report.id,'studentId',v_report.student_id,
    'month',to_char(v_report.report_month,'YYYY-MM'),
    'status',v_report.status,'version',v_report.version,
    'behaviorDescription',v_report.behavior_description,
    'followUpPlan',v_report.follow_up_plan,
    'revisionNote',v_report.revision_note,
    'updatedAt',v_report.updated_at
  ));
end;
$$;

revoke all on function public.counselor_write_report(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.counselor_write_report(uuid,text,jsonb) to service_role;
commit;
