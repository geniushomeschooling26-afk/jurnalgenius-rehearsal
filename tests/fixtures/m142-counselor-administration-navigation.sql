-- M-142B disposable candidate only. NEVER deploy to school Supabase.
begin;
grant select(name) on public.teachers,public.students to m142_counselor_admin_owner;
grant create on schema m140_counselor_private to m142_counselor_admin_owner;
set local role m142_counselor_admin_owner;
create function m140_counselor_private.m142_admin_navigation(p_digest text,p_action text,p_teacher uuid,p_cursor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare actor uuid; item record; rows jsonb:='[]'::jsonb; last_id uuid; n integer:=0;
 denied jsonb:=jsonb_build_object('success',false,'code','ADMIN_SCOPE_DENIED');
begin
 if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('bootstrap','teachers','students')
 or ((p_action='students') is distinct from (p_teacher is not null))
 or (p_action='bootstrap' and p_cursor is not null) then return jsonb_build_object('success',false,'code','INVALID_INPUT');end if;
 perform 1 from m140_counselor_private.admin_control where singleton and enabled for share;
 if not found then return jsonb_build_object('success',false,'code','ADMIN_BLOCKED');end if;
 select t.staff_id into actor from public.m047_staff_sessions t join m042_audit_prototype.staff_identities s on s.id=t.staff_id
 where t.session_digest=p_digest and t.revoked_at is null and t.expires_at>clock_timestamp()
 and s.active and s.role='academic_admin' and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch for share of t,s;
 if actor is null then return denied;end if;
 if p_action='bootstrap' then
  perform 1 from m140_counselor_private.admin_scopes where staff_id=actor and enabled order by teacher_id limit 1 for share;
  if not found then return denied;end if;
  return jsonb_build_object('success',true,'role','academic_admin');
 elsif p_action='teachers' then
  for item in select t.id,t.name,t.is_active from m140_counselor_private.admin_scopes g join public.teachers t on t.id=g.teacher_id
   where g.staff_id=actor and g.enabled and (p_cursor is null or t.id>p_cursor) order by t.id limit 50 for share of g,t
  loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
 else
  perform 1 from m140_counselor_private.admin_scopes where staff_id=actor and teacher_id=p_teacher and enabled for share;
  if not found then return denied;end if;
  for item in select s.id,s.name,s.is_active from public.m049_staff_student_scopes g join public.students s on s.id=g.student_id
   where g.staff_id=actor and g.grant_kind='manage' and (p_cursor is null or s.id>p_cursor) order by s.id limit 50 for share of g,s
  loop rows:=rows||jsonb_build_array(jsonb_build_object('id',item.id,'name',item.name,'active',item.is_active));last_id:=item.id;n:=n+1;end loop;
 end if;
 if not exists(select 1 from public.m047_staff_sessions where session_digest=p_digest and expires_at>clock_timestamp()) then return denied;end if;
 return jsonb_build_object('success',true,'rows',rows,'nextCursor',case when n=50 then last_id else null end);
end;$fn$;
reset role;
revoke create on schema m140_counselor_private from m142_counselor_admin_owner;
create function public.m142_admin_navigation(p_digest text,p_action text,p_teacher uuid,p_cursor uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $fn$
 select m140_counselor_private.m142_admin_navigation(p_digest,p_action,p_teacher,p_cursor);
$fn$;
revoke all on function public.m142_admin_navigation(text,text,uuid,uuid),m140_counselor_private.m142_admin_navigation(text,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.m142_admin_navigation(text,text,uuid,uuid),m140_counselor_private.m142_admin_navigation(text,text,uuid,uuid) to service_role;
commit;
notify pgrst,'reload schema';
