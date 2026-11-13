import crypto from 'node:crypto';

export const ADMIN_SESSION_COOKIE = 'jg_admin_session';
const SESSION_VERSION = 1;
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function sessionSecret() {
  const secret = String(process.env.ADMIN_SESSION_SECRET || '').trim();
  if (secret.length < 32) throw new Error('ADMIN_SESSION_SECRET_INVALID');
  return secret;
}

function signature(payload) {
  return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
}

function safeEqualText(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function cookies(req) {
  return String(req.headers.cookie || '')
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
    .reduce((result, item) => {
      const separator = item.indexOf('=');
      if (separator < 1) return result;
      result[item.slice(0, separator)] = decodeURIComponent(item.slice(separator + 1));
      return result;
    }, {});
}

function shouldUseSecureCookie(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return forwardedProto === 'https' || process.env.VERCEL_ENV === 'production';
}

export function createAdminSessionToken(nowMs = Date.now()) {
  const issuedAt = Math.floor(nowMs / 1000);
  const payload = Buffer.from(JSON.stringify({
    v: SESSION_VERSION,
    iat: issuedAt,
    exp: issuedAt + SESSION_TTL_SECONDS,
    // Distinct per login, including simultaneous logins in the same second.
    nonce: crypto.randomBytes(16).toString('hex'),
  })).toString('base64url');
  return `${payload}.${signature(payload)}`;
}

export function verifyAdminSessionToken(token, nowMs = Date.now()) {
  const [payload, providedSignature, ...rest] = String(token || '').split('.');
  if (!payload || !providedSignature || rest.length) return false;
  if (!safeEqualText(providedSignature, signature(payload))) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const nowSeconds = Math.floor(nowMs / 1000);
    return parsed?.v === SESSION_VERSION
      && Number.isInteger(parsed.iat)
      && Number.isInteger(parsed.exp)
      && parsed.iat <= nowSeconds + 60
      && parsed.exp > nowSeconds;
  } catch {
    return false;
  }
}

// Return a token only after its HMAC and expiry have been verified.
// Academic second-factor sessions are bound to the specific login cookie.
export function verifiedAdminSessionToken(req) {
  try {
    const value=cookies(req)[ADMIN_SESSION_COOKIE]||'';
    return verifyAdminSessionToken(value)?value:null;
  } catch {return null;}
}

export function hasValidAdminSession(req) {
  return verifiedAdminSessionToken(req)!==null;
}

export function adminSessionCookie(req) {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(createAdminSessionToken())}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (shouldUseSecureCookie(req)) parts.push('Secure');
  return parts.join('; ');
}

export function clearAdminSessionCookie(req) {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (shouldUseSecureCookie(req)) parts.push('Secure');
  return parts.join('; ');
}
