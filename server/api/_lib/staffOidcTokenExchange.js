import {takeStaffOidcExchangeProof} from './staffOidcAuthorizationFlow.js';
import {verifyStaffIdToken, resolveActiveStaffIdentity} from './staffIdentityVerification.js';

// M-046: intentionally inactive module. No route, real IdP registration,
// staff session issuance, or browser-visible ID/access tokens.
const MAX_TOKEN_RESPONSE_BYTES=32*1024;
const TIMEOUT_MS=5000;
const OPAQUE=/^[A-Za-z0-9_-]{43}$/;
const VERIFIED_STAFF_LOGINS=new WeakSet();

export class StaffOidcExchangeError extends Error {
  constructor(){super('STAFF_OIDC_EXCHANGE_REJECTED');this.name='StaffOidcExchangeError';
    this.code='STAFF_OIDC_EXCHANGE_REJECTED';}
}
function deny(){throw new StaffOidcExchangeError();}
function pinnedTokenEndpoint(endpoint,issuer){
  try{
    if(typeof endpoint!=='string'||typeof issuer!=='string'
      ||endpoint.length>512||issuer.length>512)deny();
    const url=new URL(endpoint),issuerUrl=new URL(issuer);
    // M-046 deliberately supports only SAME-ORIGIN IdP endpoints.
    // Cross-origin provider endpoints require an explicit future security
    // review and must not be inferred from an ID token or callback query.
    if(url.protocol!=='https:'||url.origin!==issuerUrl.origin
      ||issuerUrl.protocol!=='https:'
      ||url.username||url.password||url.search||url.hash||url.pathname==='/'
      ||url.href!==endpoint)deny();
    return endpoint;
  }catch{deny();}
}
async function boundedJson(response){
  if(!response||response.status!==200||response.redirected===true
    ||typeof response.headers?.get!=='function'
    ||!/^application\/json(?:\s*;\s*charset=(?:utf-8|"utf-8"))?$/i
      .test(String(response.headers.get('content-type')||'').trim()))deny();
  const declared=response.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_TOKEN_RESPONSE_BYTES))deny();
  if(typeof response.body?.getReader!=='function')deny();
  const reader=response.body.getReader(),chunks=[];
  let bytes=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(!(value instanceof Uint8Array))deny();
      bytes+=value.byteLength;
      if(bytes>MAX_TOKEN_RESPONSE_BYTES)deny();
      chunks.push(value);
    }
  }catch{deny();}
  if(bytes===0)deny();
  let data;
  try {
    data=JSON.parse(new TextDecoder('utf-8',{fatal:true})
      .decode(Buffer.concat(chunks.map(c=>Buffer.from(c)))));
  }catch{deny();}
  if(!data||typeof data!=='object'||Array.isArray(data)
    ||typeof data.access_token!=='string'||data.access_token.length<8
    ||data.access_token.length>16384
    ||typeof data.token_type!=='string'
    ||data.token_type.toLowerCase()!=='bearer'
    ||typeof data.id_token!=='string'||data.id_token.length<16
    ||data.id_token.length>16384
    ||data.error!==undefined
    ||data.expires_in!==undefined&&(!Number.isSafeInteger(data.expires_in)
      ||data.expires_in<=0||data.expires_in>86400))deny();
  return data;
}

// All inputs other than the code proof originate from server configuration.
// The proof is issued ONLY by M-044 after an atomic DB consume; claiming to
// have consumed a callback in an arbitrary JavaScript object is insufficient.
// It is burned synchronously BEFORE validation/network access: errors require
// a new OIDC login and exchange can never be retried with the same proof.
export async function exchangeAndResolveStaffOidc({
  consumed,tokenEndpoint,jwks,lookupStaff,requiredRole='academic_admin',
  fetchImpl=globalThis.fetch,nowMs=Date.now(),
}={}){
  let proof;
  try{proof=takeStaffOidcExchangeProof(consumed);}
  catch{deny();}
  try{
    const endpoint=pinnedTokenEndpoint(tokenEndpoint,proof.issuer);
    if(typeof fetchImpl!=='function'||!Number.isSafeInteger(nowMs)
      ||!OPAQUE.test(proof.codeVerifier)||!OPAQUE.test(proof.expectedNonce)
      ||typeof proof.code!=='string'||proof.code.length>2048
      ||typeof lookupStaff!=='function'||!jwks||!Array.isArray(jwks.keys))deny();
    const body=new URLSearchParams({
      grant_type:'authorization_code',client_id:proof.clientId,
      code:proof.code,redirect_uri:proof.redirectUri,
      code_verifier:proof.codeVerifier,
    });
    const controller=new AbortController();
    let response;
    const timer=setTimeout(()=>controller.abort(),TIMEOUT_MS);
    try{
      response=await fetchImpl(endpoint,{
        method:'POST',redirect:'error',credentials:'omit',
        cache:'no-store',signal:controller.signal,
        headers:{'Content-Type':'application/x-www-form-urlencoded',
          Accept:'application/json'},
        body:body.toString(),
      });
      if(response?.url&&response.url!==endpoint)deny();
      const token=await boundedJson(response);
      const identity=verifyStaffIdToken(token.id_token,{
        issuer:proof.issuer,audience:proof.clientId,jwks,
        nonce:proof.expectedNonce,nowMs,
      });
      const staff=await resolveActiveStaffIdentity(identity,lookupStaff,requiredRole);
      // Never return ID/access/refresh token or code_verifier. No cookie here.
      const result=Object.freeze({staffId:staff.staffId,role:staff.role,
        providerSubject:staff.providerSubject});
      VERIFIED_STAFF_LOGINS.add(result);
      return result;
    }finally{clearTimeout(timer);}
  }catch{deny();}
}

// M-047: only a real M-046 success can create a staff session, once.
// A JSON object bearing a staffId and role is NOT proof of authentication.
export function takeVerifiedStaffLogin(evidence){
  if(!evidence||typeof evidence!=='object'
    ||!VERIFIED_STAFF_LOGINS.delete(evidence))
    throw new StaffOidcExchangeError();
  return evidence;
}
