-- M-045 ephemeral PostgreSQL smoke test. All data synthetic, transaction rolls back.
begin;
do $check$
declare
  d text:=repeat('a',64);
  b text:=repeat('b',64);
  v_now bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  payload jsonb;
  consumed jsonb;
  invalid boolean;
begin
  if not (select relrowsecurity from pg_class where oid='public.m045_oidc_attempts'::regclass)
    or has_table_privilege('anon','public.m045_oidc_attempts','SELECT')
    or has_table_privilege('authenticated','public.m045_oidc_attempts','INSERT')
    or has_table_privilege('service_role','public.m045_oidc_attempts','UPDATE')
    or not has_table_privilege('service_role','public.m045_oidc_attempts','DELETE')
    or has_function_privilege('anon','public.m045_create_staff_oidc_attempt(jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.m045_create_staff_oidc_attempt(jsonb)','EXECUTE')
    or has_function_privilege('anon','public.m045_consume_staff_oidc_attempt(text,text)','EXECUTE')
    or has_function_privilege('authenticated','public.m045_consume_staff_oidc_attempt(text,text)','EXECUTE')
    or not has_function_privilege('service_role','public.m045_consume_staff_oidc_attempt(text,text)','EXECUTE')
  then raise exception 'M045_RESTRICTED_GRANTS_MISSING';end if;

  payload:=jsonb_build_object(
    'stateDigest',d,'bindingDigest',b,'nonce',repeat('N',43),
    'codeVerifier',repeat('V',43),'issuer','https://id.example.test',
    'clientId','jurnalgenius-academic-staff',
    'redirectUri','https://app.example.test/callback',
    'createdAt',v_now,'expiresAt',v_now+300000
  );
  set local role service_role;
  if public.m045_create_staff_oidc_attempt(payload)<>true
    then raise exception 'M045_CREATE_FAILED';end if;
  if public.m045_create_staff_oidc_attempt(payload)<>false
    then raise exception 'M045_DUPLICATE_REPLACED_OR_CREATED';end if;
  if public.m045_consume_staff_oidc_attempt(d,repeat('c',64)) is not null
    then raise exception 'M045_WRONG_BROWSER_CONSUMED';end if;
  consumed:=public.m045_consume_staff_oidc_attempt(d,b);
  if consumed is null or consumed->>'codeVerifier'<>repeat('V',43)
    or consumed->>'nonce'<>repeat('N',43)
    then raise exception 'M045_VALID_CONSUME_FAILED';end if;
  if public.m045_consume_staff_oidc_attempt(d,b) is not null
    then raise exception 'M045_REPLAY_ACCEPTED';end if;

  invalid:=false;
  begin
    perform public.m045_create_staff_oidc_attempt(payload||jsonb_build_object(
      'createdAt',v_now-600000,'expiresAt',v_now-300000,
      'stateDigest',repeat('d',64)));
  exception when check_violation then invalid:=true;
  end;
  if not invalid then raise exception 'M045_STALE_CREATE_ACCEPTED';end if;
  invalid:=false;
  begin
    perform public.m045_create_staff_oidc_attempt(payload||jsonb_build_object(
      'stateDigest',repeat('e',64),'maliciousField','not-allowed'));
  exception when check_violation then invalid:=true;
  end;
  if not invalid then raise exception 'M045_EXTRA_FIELDS_ACCEPTED';end if;
  reset role;
end;
$check$;
rollback;
