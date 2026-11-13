import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import { getAdminRetryContext, sheetMirrorConfigured } from '../_lib/adminSync.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';
import { browserOriginAllowed, validateJsonWrite } from '../_lib/requestSecurity.js';
import { syncJournalToSheet } from '../_lib/sheetSyncService.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  if (!requireAdminSession(req, res)) return;
  if (!browserOriginAllowed(req)) {
    return sendError(res, 403, 'ORIGIN_NOT_ALLOWED', 'Origin request tidak diizinkan.');
  }
  const bodyError = validateJsonWrite(req, 8 * 1024);
  if (bodyError) return sendError(res, bodyError.status, bodyError.code, bodyError.message);
  if (!await enforceRateLimit(req, res, { scope: 'admin-sync-retry', limit: 15 })) return;

  const journalId = String(req.body?.journalId || '').trim();
  if (!UUID_PATTERN.test(journalId)) {
    return sendError(res, 400, 'JOURNAL_ID_INVALID', 'ID jurnal tidak valid.');
  }
  if (!sheetMirrorConfigured()) {
    return sendError(res, 409, 'SHEET_MIRROR_NOT_CONFIGURED', 'Google Sheet mirror tidak dikonfigurasi pada environment ini.');
  }

  const startedAt = Date.now();
  try {
    const candidate = await getAdminRetryContext(journalId);
    if (candidate.state === 'missing') {
      return sendError(res, 404, 'JOURNAL_NOT_FOUND', 'Jurnal tidak ditemukan.');
    }
    if (candidate.state !== 'retryable') {
      return sendError(res, 409, 'JOURNAL_NOT_RETRYABLE', 'Jurnal ini sudah tersinkron atau tidak perlu di-retry.');
    }

    const result = await syncJournalToSheet(candidate.context);
    return res.status(200).json({
      success: true,
      source: 'supabase',
      retried: true,
      result,
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    logRequestError(context, 'admin_sync_retry_failed', error, {
      journalId,
      durationMs: Date.now() - startedAt,
    });
    return res.status(502).json({
      success: false,
      message: 'Retry sinkronisasi Google Sheet belum berhasil.',
      error: { code: 'SHEET_SYNC_RETRY_FAILED' },
      retried: true,
    });
  }
}
