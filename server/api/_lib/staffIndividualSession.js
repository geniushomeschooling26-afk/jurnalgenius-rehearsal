import crypto from 'node:crypto';
import {takeVerifiedStaffLogin} from './staffOidcTokenExchange.js';

// M-047: offline session helpers only. No HTTP route, default login fallback,
// Vercel environment switch, or Supabase migration activates this feature.
export const STAFF_SESSION_COOKIE='__Host-jg_staff_session';
export const STAFF_SESSION_TTL_SECONDS=60*60;
const OPAQUE=/^[A-Za-z0-9_-]{43}$/;
const ROLES=new Set(['academic_admin','academic_auditor']);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export class StaffSessionError extends Error {
  constructor(){super('STAFF_SESSION_UNAVAILABLE');this.name='StaffSessionError';
    this.code='STAFF_SESSION_UNAVAILABLE';}
}
function deny(){throw new StaffSessionError();}
function digest(token){
  return crypto.createHash('sha256')
    .update('jurnalgenius:staff-session:v1:'+token).digest('hex');
}
function cookie(value,maxAge){
  if(value!==''&&!OPAQUE.test(value))deny();
  return [
    STAFF_SESSION_COOKIE+'='+value,'Path=/','HttpOnly','Secure',
    'SameSite=Strict','Max-Age='+maxAge,
  ].join('; ');
}
export function clearStaffSessionCookie(){return cookie('',0);}
function tokenFromRequest(req){
  if(typeof req?.headers?.cookie!=='string')return null;
  const items=req.headers.cookie.split(';').map(v=>v.trim())
    .filter(v=>v.startsWith(STAFF_SESSION_COOKIE+'='));
  if(items.length!==1)return null; // Reject duplicate-name cookie injection.
  const token=items[0].slice(STAFF_SESSION_COOKIE.length+1);
  return OPAQUE.test(token)?token:null;
}

// Must receive evidence returned by a complete M-046 signed-ID-token exchange,
// never a staffId or role obtained directly from a browser/JSON request.
export async function issueVerifiedStaffSession(evidence,{store}={}){
  let approved;
  try {approved=takeVerifiedStaffLogin(evidence);}
  catch{deny();}
  if(!UUID.test(String(approved.staffId||''))||!ROLES.has(approved.role)
    ||typeof store?.issue!=='function')deny();
  const token=crypto.randomBytes(32).toString('base64url');
  let saved;
  try {saved=await store.issue(digest(token),approved.staffId,approved.providerSubject,approved.role);}
  catch{deny();}
  if(saved!==true)deny();
  // The 256-bit bearer is ONLY in the secure host-only cookie. DB gets a hash.
  return Object.freeze({
    setCookie:cookie(token,STAFF_SESSION_TTL_SECONDS),
    expiresInSeconds:STAFF_SESSION_TTL_SECONDS,
  });
}

// M-049: opaque digest is derived ONLY from the verified cookie format.
// This hash is NOT an authorization result. The database must still verify
// session status, authorization epoch, object ownership and role.
export function staffSessionDigestFromRequest(req){
  const token=tokenFromRequest(req);
  return token?digest(token):null;
}

// For each privileged request, look up the opaque hash in DB and recheck
// active status + role there. No JWT roles/cached claims, no silent fallback to
// shared-password admin sessions. The caller must additionally enforce CSRF,
// method, rate limit and its route-specific authorization before data access.
export async function resolveStaffSession(req,{store,requiredRole='academic_admin'}={}){
  if((requiredRole!==null&&!ROLES.has(requiredRole))
    ||typeof store?.resolve!=='function')deny();
  const token=tokenFromRequest(req);
  if(!token)return null;
  let staff;
  try{staff=await store.resolve(digest(token));}
  catch{deny();}
  if(staff===null)return null;
  if(!staff||!UUID.test(String(staff.staffId||''))
    ||!ROLES.has(staff.role)
    ||(requiredRole!==null&&staff.role!==requiredRole))return null;
  return Object.freeze({staffId:staff.staffId,role:staff.role});
}

// Server must revoke before reporting logout success; if DB is unavailable,
// fail closed instead of claiming a token was invalidated. Browser should
// still clear its cookie in the eventual HTTP handler's error path.
export async function revokeStaffSession(req,{store}={}){
  if(typeof store?.revoke!=='function')deny();
  const token=tokenFromRequest(req);
  if(!token)return Object.freeze({clearCookie:clearStaffSessionCookie(),revoked:false});
  let revoked;
  try{revoked=await store.revoke(digest(token));}
  catch{deny();}
  if(typeof revoked!=='boolean')deny();
  return Object.freeze({clearCookie:clearStaffSessionCookie(),revoked});
}

// M-048: deterministic per-session CSRF proof derived only on the server.
// Expose the result solely via a future authenticated same-origin bootstrap.
// Never accept a body/query-provided token or issue one to unauthenticated UI.
export function makeStaffSessionCsrfToken(req,{secret}={}){
  const bearer=tokenFromRequest(req);
  if(!bearer||typeof secret!=='string'||secret.length<32)deny();
  return crypto.createHmac('sha256',secret)
    .update('jurnalgenius:staff-session:csrf:v1:'+bearer)
    .digest('base64url');
}

// M-133: purpose-separated logout proof; never accepted by student/master APIs.
export function makeStaffLogoutCsrfToken(req,{secret}={}){
  const bearer=tokenFromRequest(req);
  if(!bearer||typeof secret!=='string'||secret.length<32)deny();
  return crypto.createHmac('sha256',secret)
    .update('jurnalgenius:staff-session:logout-csrf:v1:'+bearer)
    .digest('base64url');
}
