import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import {staffMasterPreviewCutoverRequested,
  executePreviewStaffMasterMutation} from '../_lib/staffMasterPreviewCutover.js';
import {executePreviewStaffMasterList} from '../_lib/staffMasterPreviewRead.js';
import { AdminTeacherError, createAdminTeacher, listAdminTeachers } from '../_lib/adminTeachers.js';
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

  const scope = req.method === 'GET' ? 'admin-teachers-read' : 'admin-teachers-write';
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
      const teachers = await listAdminTeachers();
      return res.status(200).json({ success: true, source: 'supabase', teachers, databaseDurationMs: Date.now() - startedAt });
    }

    const teacher = await createAdminTeacher(req.body);
    return res.status(201).json({ success: true, source: 'supabase', teacher, databaseDurationMs: Date.now() - startedAt });
  } catch (error) {
    if (error instanceof AdminTeacherError) {
      return sendError(res, error.status, error.code, error.message);
    }
    logRequestError(context, 'admin_teachers_failed', error, { databaseDurationMs: Date.now() - startedAt });
    return sendError(res, 503, 'ADMIN_TEACHERS_UNAVAILABLE', 'Data pengajar belum dapat diproses.');
  }
}
