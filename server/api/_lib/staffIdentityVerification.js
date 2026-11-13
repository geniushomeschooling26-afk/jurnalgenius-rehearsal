import crypto from 'node:crypto';

// M-043: offline verification core ONLY. Intentionally no HTTP route, cookie,
// login callback, or automatic activation. Caller MUST securely complete OIDC
// authorization-code + PKCE, verify state, obtain its ID token server-side,
// and load JWKS from pinned issuer metadata, not from client-provided headers.
const BASE64URL=/^[A-Za-z0-9_-]+$/;
const NONCE=/^[A-Za-z0-9_-]{16,256}$/;
const SUBJECT=/^[^\u0000-\u001f\u007f]{1,256}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const KEYID=/^[A-Za-z0-9._:-]{1,128}$/;
// Prevent a caller from forging a plain object that looks like verified ID evidence.
const VERIFIED_EVIDENCE=new WeakSet();

export class StaffIdentityError extends Error {
  constructor(code='STAFF_IDENTITY_REJECTED'){
    super(code);this.name='StaffIdentityError';this.code=code;
  }
}
function reject(){throw new StaffIdentityError();}
function issuerValid(value){
  try {
    if(typeof value!=='string'||value.length>512)return false;
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password
      && !url.search && !url.hash && url.origin!=='null'
      && (url.toString()===value||url.origin===value);
  } catch {return false;}
}
function parseEncodedJson(raw){
  if(typeof raw!=='string'||!raw.length||!BASE64URL.test(raw))reject();
  const bytes=Buffer.from(raw,'base64url');
  if(bytes.toString('base64url')!==raw||bytes.length>8192)reject();
  try {
    const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(!value||typeof value!=='object'||Array.isArray(value))reject();
    return value;
  } catch {reject();}
}
function numericTime(value){
  return Number.isSafeInteger(value)&&value>=0;
}

// This function is not a credential exchange. A verified ID Token does not by
// itself authorize any protected route; lookup of an active staff record follows.
export function verifyStaffIdToken(idToken,{issuer,audience,jwks,nonce,nowMs=Date.now()}={}){
  if(!issuerValid(issuer)||typeof audience!=='string'||audience.length<8
    ||audience.length>256||!NONCE.test(String(nonce||''))
    ||!jwks||!Array.isArray(jwks.keys)||jwks.keys.length>30
    ||!Number.isFinite(nowMs))reject();
  if(typeof idToken!=='string'||idToken.length>16384)reject();
  const parts=idToken.split('.');
  if(parts.length!==3||!parts.every(x=>x&&BASE64URL.test(x)))reject();
  const header=parseEncodedJson(parts[0]),claims=parseEncodedJson(parts[1]);
  if(header.alg!=='RS256'||!KEYID.test(String(header.kid||''))
    ||(header.typ!==undefined&&header.typ!=='JWT')
    ||['jwk','jku','x5c','x5u','crit','b64'].some(x=>Object.hasOwn(header,x)))reject();
  const keys=jwks.keys.filter(k=>k&&k.kid===header.kid);
  if(keys.length!==1)reject();
  const k=keys[0];
  if(k.kty!=='RSA'||k.alg!==undefined&&k.alg!=='RS256'
    ||k.use!==undefined&&k.use!=='sig'
    ||k.key_ops!==undefined&&(!Array.isArray(k.key_ops)||!k.key_ops.includes('verify'))
    ||typeof k.n!=='string'||typeof k.e!=='string'
    ||['d','p','q','dp','dq','qi','oth','x5u','x5c'].some(x=>Object.hasOwn(k,x)))reject();
  try {
    const key=crypto.createPublicKey({key:{kty:'RSA',n:k.n,e:k.e},format:'jwk'});
    if(key.asymmetricKeyType!=='rsa'||!Number.isInteger(key.asymmetricKeyDetails?.modulusLength)
      ||key.asymmetricKeyDetails.modulusLength<2048)reject();
    const signature=Buffer.from(parts[2],'base64url');
    if(signature.toString('base64url')!==parts[2]
      ||!crypto.verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),
        {key,padding:crypto.constants.RSA_PKCS1_PADDING},signature))reject();
  } catch {reject();}

  const aud=claims.aud;
  if(claims.iss!==issuer||!SUBJECT.test(String(claims.sub||''))||typeof claims.sub!=='string'
    ||!(aud===audience||Array.isArray(aud)&&aud.includes(audience))
    ||Array.isArray(aud)&&aud.length!==1&&claims.azp!==audience
    ||claims.azp!==undefined&&claims.azp!==audience
    ||claims.nonce!==nonce)reject();
  const now=Math.floor(nowMs/1000);
  if(!numericTime(claims.iat)||!numericTime(claims.exp)
    ||claims.exp<=now-60||claims.iat>now+60
    ||claims.exp<=claims.iat||claims.exp-claims.iat>3600
    ||now-claims.iat>600
    ||claims.nbf!==undefined&&(!numericTime(claims.nbf)||claims.nbf>now+60)
    ||claims.auth_time!==undefined&&(!numericTime(claims.auth_time)||claims.auth_time>now+60))reject();
  // Stable opaque lookup key; never derive privileges from email/user_metadata.
  const providerSubject='oidc:'+crypto.createHash('sha256')
    .update(issuer+'\0'+claims.sub).digest('hex');
  const evidence=Object.freeze({providerSubject,issuer,verifiedAt:new Date(nowMs).toISOString()});
  VERIFIED_EVIDENCE.add(evidence);
  return evidence;
}

// The identity directory MUST be server-side with authoritative active/role
// records. The function never reads any role claims from the OIDC token.
export async function resolveActiveStaffIdentity(verifiedIdentity,lookupStaff,requiredRole='academic_admin'){
  if(!verifiedIdentity||typeof verifiedIdentity!=='object'
    ||!VERIFIED_EVIDENCE.has(verifiedIdentity)
    ||typeof verifiedIdentity.providerSubject!=='string'
    ||!/^oidc:[a-f0-9]{64}$/.test(verifiedIdentity.providerSubject)
    ||typeof lookupStaff!=='function'
    ||!['academic_admin','academic_auditor'].includes(requiredRole))reject();
  let staff;
  try {staff=await lookupStaff(verifiedIdentity.providerSubject);}
  catch {reject();}
  if(!staff||!UUID.test(String(staff.id||''))
    ||staff.provider_subject!==verifiedIdentity.providerSubject
    ||staff.active!==true||staff.role!==requiredRole)reject();
  return Object.freeze({staffId:staff.id,role:staff.role,
    providerSubject:verifiedIdentity.providerSubject});
}
