import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import { getAdminRecapSessions } from '../_lib/adminRecap.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

export default async function handler(req, res) {
  if(blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }

  if (!requireAdminSession(req, res)) return;

  const allowed = await enforceRateLimit(req, res, { scope: 'admin-recap', limit: 90 });
  if (!allowed) return;

  const month = String(req.query.month || '').trim();
  if (!MONTH_PATTERN.test(month)) {
    return sendError(res, 400, 'MONTH_INVALID', 'Parameter month harus berformat YYYY-MM.');
  }

  const startedAt = Date.now();
  try {
    const result = await getAdminRecapSessions(month);
    return res.status(200).json({
      success: true,
      source: 'supabase',
      month,
      sessions: result.sessions,
      truncated: result.truncated,
      databaseDurationMs: Date.now() - startedAt,
    });
  } catch (error) {
    logRequestError(context, 'admin_recap_failed', error, {
      month,
      databaseDurationMs: Date.now() - startedAt,
    });
    return sendError(res, 503, 'ADMIN_RECAP_READ_FAILED', 'Rekap sesi belum dapat dimuat dari database.');
  }
}
