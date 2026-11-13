import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import {staffMasterPreviewCutoverRequested,
  executePreviewStaffMasterMutation} from '../_lib/staffMasterPreviewCutover.js';
import {executePreviewStaffMasterList} from '../_lib/staffMasterPreviewRead.js';
import { AdminSubjectError, createAdminSubject, listAdminSubjects } from '../_lib/adminSubjects.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';
import { browserOriginAllowed, validateJsonWrite } from '../_lib/requestSecurity.js';

function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

export default async function handler(req, res) {
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }
  if (req.method === 'GET' &&
    (staffMasterPreviewCutoverRequested() ||
      req.headers?.['x-jg-staff-mode']!==undefined)) {
    return executePreviewStaffMasterList(req, res);
  }
  if (req.method === 'POST' &&
    (staffMasterPreviewCutoverRequested() ||
      req.headers?.['x-jg-staff-mode']!==undefined)) {
    return executePreviewStaffMasterMutation(req, res);
  }
  if(blockLegacyM143(req,res))return;
  if (!requireAdminSession(req, res)) return;

  const scope = req.method === 'GET' ? 'admin-subjects-read' : 'admin-subjects-write';
  const limit = req.method === 'GET' ? 90 : 30;
  if (!await enforceRateLimit(req, res, { scope, limit })) return;

  if (req.method === 'POST') {
    if (!browserOriginAllowed(req)) {
      return sendError(res, 403, 'ORIGIN_NOT_ALLOWED', 'Origin request tidak diizinkan.');
    }
    const bodyError = validateJsonWrite(req, 16 * 1024);
    if (bodyError) return sendError(res, bodyError.status, bodyError.code, bodyError.message);
  }

  const startedAt = Date.now();
  try {
    if (req.method === 'GET') {
      const subjects = await listAdminSubjects();
      return res.status(200).json({ success: true, source: 'supabase', subjects, databaseDurationMs: Date.now() - startedAt });
    }

    const subject = await createAdminSubject(req.body);
    return res.status(201).json({ success: true, source: 'supabase', subject, databaseDurationMs: Date.now() - startedAt });
  } catch (error) {
    if (error instanceof AdminSubjectError) {
      return sendError(res, error.status, error.code, error.message);
    }
    logRequestError(context, 'admin_subjects_failed', error, { databaseDurationMs: Date.now() - startedAt });
    return sendError(res, 503, 'ADMIN_SUBJECTS_UNAVAILABLE', 'Data mata pelajaran belum dapat diproses.');
  }
}
