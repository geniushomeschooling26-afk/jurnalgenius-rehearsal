import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { verifyAdminPassword } from '../_lib/adminPassword.js';
import { adminSessionCookie } from '../_lib/adminSession.js';
import { clearAcademicCookie } from '../_lib/academicAuth.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';
import { browserOriginAllowed, validateJsonWrite } from '../_lib/requestSecurity.js';

function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

export default async function handler(req, res) {
  if(blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }

  if (!browserOriginAllowed(req)) {
    return sendError(res, 403, 'ORIGIN_NOT_ALLOWED', 'Origin request tidak diizinkan.');
  }

  const bodyError = validateJsonWrite(req, 8 * 1024);
  if (bodyError) return sendError(res, bodyError.status, bodyError.code, bodyError.message);

  const allowed = await enforceRateLimit(req, res, {
    scope: 'admin-login',
    limit: 10,
    windowSeconds: 15 * 60,
  });
  if (!allowed) return;

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password || password.length > 200) {
    return sendError(res, 422, 'ADMIN_PASSWORD_INVALID', 'Password admin wajib diisi.');
  }

  try {
    if (!verifyAdminPassword(password)) {
      return sendError(res, 401, 'ADMIN_CREDENTIALS_INVALID', 'Password admin tidak benar.');
    }

    res.setHeader('Set-Cookie', [clearAcademicCookie(req), adminSessionCookie(req)]);
    return res.status(200).json({ success: true, authenticated: true });
  } catch (error) {
    logRequestError(context, 'admin_login_failed', error);
    return sendError(res, 503, 'ADMIN_AUTH_CONFIG_INVALID', 'Konfigurasi login admin belum siap.');
  }
}
