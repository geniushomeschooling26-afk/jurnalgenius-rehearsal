import crypto from 'node:crypto';
import { verifiedAdminSessionToken } from './adminSession.js';

export const ACADEMIC_COOKIE = 'jg_academic_session';
const TTL = 4 * 60 * 60;
function secret() {
  const value = String(process.env.ACADEMIC_ADMIN_SESSION_SECRET || '').trim();
  if (value.length < 32) throw new Error('ACADEMIC_SESSION_SECRET_INVALID');
  return value;
}
function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}
function equal(left, right) {
  const a=Buffer.from(String(left||'')),b=Buffer.from(String(right||''));
  return a.length===b.length && crypto.timingSafeEqual(a,b);
}
function cookieToken(req) {
  const item=String(req.headers?.cookie||'').split(';')
    .map(v=>v.trim()).find(v=>v.startsWith(ACADEMIC_COOKIE+'='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(ACADEMIC_COOKIE.length+1)); }
  catch { return ''; }
}
function isSecure(req) {
  return String(req.headers?.['x-forwarded-proto']||'').split(',')[0].trim()==='https'
    || process.env.VERCEL_ENV==='production';
}
function adminBinding(adminToken) {
  if(typeof adminToken!=='string'||!adminToken)
    throw new Error('ACADEMIC_ADMIN_BINDING_REQUIRED');
  return crypto.createHash('sha256').update(adminToken).digest('hex');
}
export function createAcademicToken(nowMs=Date.now(),adminToken) {
  const now=Math.floor(nowMs/1000);
  const payload=Buffer.from(JSON.stringify({v:2,iat:now,exp:now+TTL,
    scope:'academic_admin',adminBinding:adminBinding(adminToken)})).toString('base64url');
  return payload+'.'+sign(payload);
}
export function verifyAcademicToken(token,nowMs=Date.now(),adminToken) {
  try {
    if(!adminToken)return false;
    const [payload,sig,...extra]=String(token||'').split('.');
    if(!payload||!sig||extra.length||!equal(sig,sign(payload)))return false;
    const d=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    const now=Math.floor(nowMs/1000);
    return d?.v===2 && d?.scope==='academic_admin'
      && d.adminBinding===adminBinding(adminToken)
      && Number.isInteger(d.iat) && Number.isInteger(d.exp)
      && d.iat<=now+60 && d.exp>now && d.exp-d.iat===TTL;
  } catch {return false;}
}
export function academicSessionCookie(req) {
  const parts=[ACADEMIC_COOKIE+'='+encodeURIComponent(createAcademicToken(Date.now(),verifiedAdminSessionToken(req))),
    'Path=/','HttpOnly','SameSite=Strict','Max-Age='+TTL];
  if(isSecure(req))parts.push('Secure');
  return parts.join('; ');
}
export function clearAcademicCookie(req) {
  const parts=[ACADEMIC_COOKIE+'=','Path=/','HttpOnly','SameSite=Strict','Max-Age=0'];
  if(isSecure(req))parts.push('Secure');
  return parts.join('; ');
}
export function hasAcademicSession(req) {
  const adminToken=verifiedAdminSessionToken(req);
  return Boolean(adminToken&&verifyAcademicToken(cookieToken(req),Date.now(),adminToken));
}
export function requireAcademicSession(req,res) {
  // Distinguish first-level admin expiry from the four-hour academic gate.
  // The browser must never keep protected data visible after either failure.
  const adminToken=verifiedAdminSessionToken(req);
  if(!adminToken){
    res.status(401).json({success:false,message:'Sesi admin tidak valid.',
      error:{code:'ADMIN_UNAUTHORIZED'}});
    return false;
  }
  if(verifyAcademicToken(cookieToken(req),Date.now(),adminToken))return true;
  res.status(401).json({success:false,message:'Login akademik khusus diperlukan.',
    error:{code:'ACADEMIC_UNAUTHORIZED'}});
  return false;
}
