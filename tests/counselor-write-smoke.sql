-- Isolated PostgreSQL transaction: no production data.
begin;
insert into public.teachers (id,code,name) values
 ('10000000-0000-4000-8000-000000000002','counselor-rpc-test','Counselor RPC Test'),
 ('10000000-0000-4000-8000-000000000003','other-counselor-test','Other Counselor Test');
insert into public.students (id,code,name,level,category)
values ('20000000-0000-4000-8000-000000000002','SDFIX002','Student RPC Fixture','SD','SD');
do $$
declare
 r jsonb;
 v_report_id uuid;
 v_count integer;
begin
 if has_function_privilege('anon','public.counselor_write_report(uuid,text,jsonb)','EXECUTE')
 or has_function_privilege('authenticated','public.counselor_write_report(uuid,text,jsonb)','EXECUTE')
 then raise exception 'Browser roles must not execute counselor write RPC'; end if;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000002','create',
  jsonb_build_object('studentId','20000000-0000-4000-8000-000000000002',
    'month','2026-10-01','behaviorDescription','Perkembangan baik',
    'followUpPlan','Lanjutkan pendampingan')
 );
 if r->>'success' <> 'true' or (r->'data'->>'version')::integer<>1
 then raise exception 'Create failed: %',r; end if;
 v_report_id := (r->'data'->>'id')::uuid;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000002','create',
  jsonb_build_object('studentId','20000000-0000-4000-8000-000000000002',
    'month','2026-10-01','behaviorDescription','Duplicated','followUpPlan','Duplicated')
 );
 if r->>'code'<>'REPORT_ALREADY_EXISTS'
 then raise exception 'Duplicate create not rejected: %',r; end if;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000003','edit',
  jsonb_build_object('reportId',v_report_id,'expectedVersion',1,
    'behaviorDescription','Berubah','followUpPlan','Pendampingan')
 );
 if r->>'code'<>'REPORT_NOT_FOUND'
 then raise exception 'Ownership check failed: %',r; end if;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000002','edit',
  jsonb_build_object('reportId',v_report_id,'expectedVersion',1,
    'behaviorDescription','Berubah','followUpPlan','Pendampingan')
 );
 if r->>'success'<>'true' or (r->'data'->>'version')::integer<>2
 then raise exception 'Edit failed: %',r; end if;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000002','edit',
  jsonb_build_object('reportId',v_report_id,'expectedVersion',1,
    'behaviorDescription','Stale','followUpPlan','Stale')
 );
 if r->>'code'<>'VERSION_CONFLICT' then raise exception 'Stale edit accepted: %',r; end if;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000002','submit',
  jsonb_build_object('reportId',v_report_id,'expectedVersion',2)
 );
 if r->>'success'<>'true' or (r->'data'->>'version')::integer<>3
   or r->'data'->>'status'<>'submitted'
 then raise exception 'Submit failed: %',r; end if;

 r := public.counselor_write_report(
  '10000000-0000-4000-8000-000000000002','edit',
  jsonb_build_object('reportId',v_report_id,'expectedVersion',3,
    'behaviorDescription','Locked','followUpPlan','Locked')
 );
 if r->>'code'<>'REPORT_LOCKED' then raise exception 'Submitted report edited: %',r; end if;

 select count(*) into v_count from public.counselor_report_events where report_id=v_report_id;
 if v_count<>3 then raise exception 'Wrong audit event count %, expected 3',v_count; end if;
end $$;
rollback;
