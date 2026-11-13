import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { clearAdminSessionCookie, hasValidAdminSession } from '../_lib/adminSession.js';
import { clearAcademicCookie } from '../_lib/academicAuth.js';
import { beginRequest } from '../_lib/requestContext.js';
import { browserOriginAllowed } from '../_lib/requestSecurity.js';

function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

export default async function handler(req, res) {
  if(blockLegacyM143(req,res))return;
  beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    return res.status(200).json({
      success: true,
      authenticated: hasValidAdminSession(req),
    });
  }

  if (req.method === 'DELETE') {
    if (!browserOriginAllowed(req)) {
      return sendError(res, 403, 'ORIGIN_NOT_ALLOWED', 'Origin request tidak diizinkan.');
    }
    res.setHeader('Set-Cookie', [clearAdminSessionCookie(req), clearAcademicCookie(req)]);
    return res.status(200).json({ success: true, authenticated: false });
  }

  res.setHeader('Allow', 'GET, DELETE');
  return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
}
