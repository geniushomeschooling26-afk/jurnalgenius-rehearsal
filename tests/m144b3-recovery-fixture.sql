-- Pending and consumed attempt are both valid at backup time. Synthetic digests only.
begin;
set local role service_role;
do $fixture$
declare ms bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint; d text;
begin
 foreach d in array array[repeat('8',64),repeat('9',64)] loop
 if public.m138_create_oidc_attempt(jsonb_build_object('stateDigest',d,'bindingDigest',repeat('a',64),'nonce',repeat('N',43),'codeVerifier',repeat('V',43),'issuer','https://synthetic.invalid/auth/v1','clientId','synthetic-b3','redirectUri','https://synthetic.invalid/callback','createdAt',ms,'expiresAt',ms+300000)) is distinct from true then raise exception 'M144B3_ATTEMPT_SEED';end if;
 end loop;
end;$fixture$;
commit;
