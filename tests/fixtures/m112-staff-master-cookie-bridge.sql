-- M-112 disposable Docker bridge: NEVER DEPLOY to school or staging.
-- Installed AFTER M-111, no production migrations or routes.
begin;
do $pre$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
    where oid='m108_master_private.m107_guarded_master_write(text,text,text,uuid,text,text,boolean,bigint,text,integer)'::regprocedure)
    is distinct from 'm108_master_owner'
  then raise exception 'M112_PRIVATE_OWNER_REQUIRED' using errcode='23514';end if;
  if not exists(select 1 from pg_class where relname='m111_teacher_code_ci_uq')
  then raise exception 'M112_REQUIRES_M111_UNIQUE_INDEX' using errcode='23514';end if;
end;
$pre$;
-- Fixed synthetic opaque digests, created from domain-prefixed SHA-256
-- over Buffer.alloc(32,42..45).toString('base64url'). No raw tokens in DB.
insert into public.m047_staff_sessions(
  session_digest,staff_id,issued_role,auth_epoch,created_at,expires_at)
select v.digest,s.id,s.role,s.m047_auth_epoch,now(),now()+interval '1 hour'
from (values
  ('6c73d0a254e86f02ee6bdc83b773046dabbf01d30abd6784fb54a63f1f9aa74a',
   '47000000-0000-4000-8000-000000000001'::uuid),
  ('671ebf8de286157aaff643c48237361bc4bf3ea3a36d6029fbdbb86eb6be970f',
   '47000000-0000-4000-8000-000000000001'::uuid),
  ('d1e555b2454f5821b6ba658c0841930487d6e4dbe11de737b3b88c11a6a5e065',
   '47000000-0000-4000-8000-000000000001'::uuid),
  ('30e4d031a5699ea8d4c652beb6fc5c3a9b4aa13cae9ec809dd8f3d4bf57c2c53',
   '47000000-0000-4000-8000-000000000002'::uuid)
) as v(digest,staff_id)
join m042_audit_prototype.staff_identities s on s.id=v.staff_id
where s.active and s.role in ('academic_admin','academic_auditor');
-- Resolver privilege is narrow: existing m108 NONBYPASSRLS owner and
-- private RLS policy, no postgres-owned security-definer callable to browser.
set local role m108_master_owner;
create function m108_master_private.m112_resolve_staff_session(p_digest text)
returns jsonb language sql security definer
set search_path=pg_catalog,pg_temp as $m112$
  select jsonb_build_object('staffId',s.id,'role',s.role)
  from public.m047_staff_sessions t
  join m042_audit_prototype.staff_identities s on s.id=t.staff_id
  where p_digest ~ '^[a-f0-9]{64}$'
    and t.session_digest=p_digest and t.revoked_at is null
    and t.expires_at>clock_timestamp() and s.active
    and t.issued_role=s.role and t.auth_epoch=s.m047_auth_epoch;
$m112$;
reset role;
create function public.m112_resolve_staff_session(p_digest text)
returns jsonb language sql security invoker
set search_path=pg_catalog,pg_temp as $m112$
  select m108_master_private.m112_resolve_staff_session(p_digest);
$m112$;
revoke all on function m108_master_private.m112_resolve_staff_session(text)
  from public,anon,authenticated;
revoke all on function public.m112_resolve_staff_session(text)
  from public,anon,authenticated;
grant execute on function m108_master_private.m112_resolve_staff_session(text)
  to service_role;
grant execute on function public.m112_resolve_staff_session(text)
  to service_role;
do $check$
begin
  if (select pg_get_userbyid(proowner) from pg_proc
    where oid='m108_master_private.m112_resolve_staff_session(text)'::regprocedure)
    is distinct from 'm108_master_owner'
  then raise exception 'M112_RESOLVER_NOT_PRIVATE_OWNER' using errcode='23514';end if;
  if has_table_privilege('service_role','public.m047_staff_sessions','SELECT')
  then raise exception 'M112_SERVICE_PRIVATE_SESSIONS_EXPOSED' using errcode='23514';end if;
  if has_any_column_privilege('service_role','public.teachers','UPDATE')
    or has_any_column_privilege('service_role','public.subjects','UPDATE')
  then raise exception 'M112_DIRECT_MASTER_DML_REOPENED' using errcode='23514';end if;
end;
$check$;
commit;
notify pgrst,'reload schema';
