import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAcademicSession } from '../_lib/academicAuth.js';
import { AdminCounselorError, listAdminCounselorReports } from '../_lib/adminCounselorReports.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';

function fail(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

export default async function handler(req, res) {
  if(blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return fail(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }
  if (!requireAcademicSession(req, res)) return;
  if (!await enforceRateLimit(req, res, { scope: 'admin-counselor-read', limit: 90 })) return;
  if (res.getHeader?.('X-RateLimit-Degraded') === '1') {
    return fail(res, 503, 'RATE_LIMIT_UNAVAILABLE', 'Pemeriksaan batas akses tidak tersedia.');
  }

  try {
    const result = await listAdminCounselorReports(req.query || {});
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    if (error instanceof AdminCounselorError) return fail(res, error.status, error.code, error.message);
    logRequestError(context, 'admin_counselor_reports_failed', error);
    return fail(res, 503, 'ADMIN_COUNSELOR_REPORTS_UNAVAILABLE', 'Laporan belum dapat dimuat.');
  }
}
