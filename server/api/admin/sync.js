import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import { getAdminSyncOverview } from '../_lib/adminSync.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';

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
  if (!await enforceRateLimit(req, res, { scope: 'admin-sync-read', limit: 90 })) return;

  const startedAt = Date.now();
  try {
    const sync = await getAdminSyncOverview();
    return res.status(200).json({
      success: true,
      source: 'supabase',
      sync,
      databaseDurationMs: Date.now() - startedAt,
    });
  } catch (error) {
    logRequestError(context, 'admin_sync_read_failed', error, {
      databaseDurationMs: Date.now() - startedAt,
    });
    return sendError(res, 503, 'ADMIN_SYNC_READ_FAILED', 'Status sinkronisasi belum dapat dimuat.');
  }
}
