import {blockLegacyM143} from '../../../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../../../_lib/adminAuth.js';
import {staffMasterPreviewCutoverRequested,
  executePreviewStaffMasterMutation} from '../../../_lib/staffMasterPreviewCutover.js';
import { AdminSubjectError, setAdminSubjectActive } from '../../../_lib/adminSubjects.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../../../_lib/requestContext.js';
import { browserOriginAllowed, validateJsonWrite } from '../../../_lib/requestSecurity.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

function subjectId(req) {
  const value = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  return String(value || '').trim();
}

export default async function handler(req, res) {
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }
  if (staffMasterPreviewCutoverRequested() ||
    req.headers?.['x-jg-staff-mode']!==undefined) {
    return executePreviewStaffMasterMutation(req, res);
  }
  if(blockLegacyM143(req,res))return;
  if (!requireAdminSession(req, res)) return;
  if (!browserOriginAllowed(req)) {
    return sendError(res, 403, 'ORIGIN_NOT_ALLOWED', 'Origin request tidak diizinkan.');
  }
  const bodyError = validateJsonWrite(req, 8 * 1024);
  if (bodyError) return sendError(res, bodyError.status, bodyError.code, bodyError.message);
  if (!await enforceRateLimit(req, res, { scope: 'admin-subjects-write', limit: 30 })) return;

  const id = subjectId(req);
  if (!UUID_PATTERN.test(id)) {
    return sendError(res, 400, 'SUBJECT_ID_INVALID', 'ID mata pelajaran tidak valid.');
  }

  const startedAt = Date.now();
  try {
    const subject = await setAdminSubjectActive(id, req.body?.isActive);
    return res.status(200).json({ success: true, source: 'supabase', subject, databaseDurationMs: Date.now() - startedAt });
  } catch (error) {
    if (error instanceof AdminSubjectError) {
      return sendError(res, error.status, error.code, error.message);
    }
    logRequestError(context, 'admin_subject_status_failed', error, { subjectId: id, databaseDurationMs: Date.now() - startedAt });
    return sendError(res, 503, 'ADMIN_SUBJECT_STATUS_FAILED', 'Status mata pelajaran belum dapat diubah.');
  }
}
