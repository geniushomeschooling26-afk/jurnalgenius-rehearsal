import crypto from 'node:crypto';
import { supabaseRest } from './supabase.js';

export const COUNSELOR_SESSION_COOKIE = 'jg_counselor_session';
const TOKEN_VERSION = 1;
const TTL_SECONDS = 4 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function config() {
  const teacherCode = String(process.env.COUNSELOR_TEACHER_CODE || '').trim();
  const secret = String(process.env.COUNSELOR_SESSION_SECRET || '').trim();
  if (!teacherCode || secret.length < 32) throw new Error('COUNSELOR_AUTH_CONFIG_MISSING');
  return { teacherCode, secret };
}

export function counselorTeacherCode() {
  return config().teacherCode;
}

function sign(text) {
  return crypto.createHmac('sha256', config().secret).update(text).digest('base64url');
}

function equal(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function cookieValue(req) {
  const cookies = String(req.headers?.cookie || '').split(';');
  const pair = cookies.find((part) => part.trim().startsWith(COUNSELOR_SESSION_COOKIE + '='));
  if (!pair) return '';
  try {
    return decodeURIComponent(pair.trim().slice(COUNSELOR_SESSION_COOKIE.length + 1));
  } catch { return ''; }
}

function secure(req) {
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https' || process.env.VERCEL_ENV === 'production';
}

export function createCounselorSessionToken(teacherId, nowMs = Date.now()) {
  if (!UUID.test(String(teacherId))) throw new Error('COUNSELOR_TEACHER_ID_INVALID');
  const now = Math.floor(nowMs / 1000);
  const payload = Buffer.from(JSON.stringify({
    v: TOKEN_VERSION, teacherId, iat: now, exp: now + TTL_SECONDS,
  })).toString('base64url');
  return payload + '.' + sign(payload);
}

export function verifyCounselorSessionToken(token, nowMs = Date.now()) {
  try {
    const [payload, signature, ...extra] = String(token || '').split('.');
    if (!payload || !signature || extra.length || !equal(signature, sign(payload))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const now = Math.floor(nowMs / 1000);
    if (data?.v !== TOKEN_VERSION || !UUID.test(String(data?.teacherId || ''))
      || !Number.isInteger(data.iat) || !Number.isInteger(data.exp)
      || data.iat > now + 60 || data.exp <= now || data.exp - data.iat !== TTL_SECONDS) return null;
    return { teacherId: data.teacherId };
  } catch { return null; }
}

export function counselorSessionCookie(req, teacherId) {
  const parts = [
    COUNSELOR_SESSION_COOKIE + '=' + encodeURIComponent(createCounselorSessionToken(teacherId)),
    'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=' + TTL_SECONDS,
  ];
  if (secure(req)) parts.push('Secure');
  return parts.join('; ');
}

export function clearCounselorSessionCookie(req) {
  const parts = [COUNSELOR_SESSION_COOKIE + '=', 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (secure(req)) parts.push('Secure');
  return parts.join('; ');
}

// Do not trust the signed cookie alone: check the linked teacher is still active.
export async function lookupActiveCounselor(teacherId) {
  if (!UUID.test(String(teacherId))) return null;
  const code = counselorTeacherCode();
  const select = encodeURIComponent('id,code,name');
  const path = 'teachers?id=eq.' + encodeURIComponent(teacherId)
    + '&code=eq.' + encodeURIComponent(code) + '&is_active=eq.true&select=' + select + '&limit=1';
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error('COUNSELOR_TEACHER_READ_FAILED');
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function currentCounselor(req) {
  const token = verifyCounselorSessionToken(cookieValue(req));
  return token ? lookupActiveCounselor(token.teacherId) : null;
}

export async function requireCounselorSession(req, res) {
  try {
    const counselor = await currentCounselor(req);
    if (counselor) return counselor;
    res.status(401).json({
      success: false,
      error: { code: 'COUNSELOR_UNAUTHORIZED' },
      message: 'Sesi guru konselor tidak valid atau sudah berakhir.',
    });
  } catch {
    // A database failure must never grant counselor access.
    res.status(503).json({
      success: false,
      error: { code: 'COUNSELOR_AUTH_UNAVAILABLE' },
      message: 'Verifikasi akses konselor sedang tidak tersedia.',
    });
  }
  return null;
}
