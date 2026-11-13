import {supabaseRest} from './supabase.js';

// M-045: prepared adapter for an INACTIVE OIDC flow. The corresponding SQL
// functions exist ONLY in tests/fixtures/m045-oidc-atomic-store.sql.
// Do not wire into any production login route or deploy schema implicitly.
const SHA=/^[a-f0-9]{64}$/;
const OPAQUE=/^[A-Za-z0-9_-]{43}$/;
const EXPECTED_KEYS=[
  'bindingDigest','clientId','codeVerifier','createdAt','expiresAt',
  'issuer','nonce','redirectUri','stateDigest',
].join(',');
function strictRecord(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)
    ||Object.keys(value).sort().join(',')!==EXPECTED_KEYS
    ||!SHA.test(value.stateDigest)||!SHA.test(value.bindingDigest)
    ||!OPAQUE.test(value.nonce)||!OPAQUE.test(value.codeVerifier)
    ||typeof value.issuer!=='string'||!value.issuer.startsWith('https://')
    ||typeof value.clientId!=='string'||value.clientId.length<8||value.clientId.length>128
    ||typeof value.redirectUri!=='string'||!value.redirectUri.startsWith('https://')
    ||!Number.isSafeInteger(value.createdAt)||!Number.isSafeInteger(value.expiresAt)
    ||value.expiresAt-value.createdAt!==300000)
    throw new Error('M045_OIDC_ATTEMPT_INVALID');
  return value;
}
async function callRpc(rest,path,body) {
  const response=await rest('rpc/'+path,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),timeoutMs:10000,
  });
  if(!response?.ok)throw new Error('M045_OIDC_ATTEMPT_STORE_UNAVAILABLE');
  try{return await response.json();}
  catch{throw new Error('M045_OIDC_ATTEMPT_STORE_INVALID_RESPONSE');}
}
export function makeStaffOidcAttemptStore({rest=supabaseRest}={}) {
  if(typeof rest!=='function')throw new Error('M045_OIDC_REST_REQUIRED');
  return Object.freeze({
    async createIfAbsent(record) {
      const safe=strictRecord(record);
      const result=await callRpc(rest,'m045_create_staff_oidc_attempt',{p_record:safe});
      if(typeof result!=='boolean')
        throw new Error('M045_OIDC_ATTEMPT_STORE_INVALID_RESPONSE');
      return result;
    },
    async consumeOnce({stateDigest,bindingDigest}={}) {
      if(typeof stateDigest!=='string'||!SHA.test(stateDigest)
        ||typeof bindingDigest!=='string'||!SHA.test(bindingDigest))
        throw new Error('M045_OIDC_ATTEMPT_INVALID');
      const result=await callRpc(rest,'m045_consume_staff_oidc_attempt',{
        p_state_digest:stateDigest,p_binding_digest:bindingDigest,
      });
      if(result===null)return null;
      const record=strictRecord(result);
      if(record.stateDigest!==stateDigest||record.bindingDigest!==bindingDigest)
        throw new Error('M045_OIDC_ATTEMPT_STORE_INVALID_RESPONSE');
      return record;
    },
  });
}
