import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import { getAdminDashboard } from '../_lib/adminDashboard.js';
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
  if (!await enforceRateLimit(req, res, { scope: 'admin-dashboard', limit: 90 })) return;

  const month = String(req.query.month || '').trim();
  if (!MONTH_PATTERN.test(month)) {
    return sendError(res, 400, 'MONTH_INVALID', 'Parameter month harus berformat YYYY-MM.');
  }

  const startedAt = Date.now();
  try {
    const dashboard = await getAdminDashboard(month);
    return res.status(200).json({
      success: true,
      source: 'supabase',
      dashboard,
      databaseDurationMs: Date.now() - startedAt,
    });
  } catch (error) {
    logRequestError(context, 'admin_dashboard_failed', error, {
      month,
      databaseDurationMs: Date.now() - startedAt,
    });
    return sendError(res, 503, 'ADMIN_DASHBOARD_READ_FAILED', 'Dashboard admin belum dapat dimuat dari database.');
  }
}
