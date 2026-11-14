import {denyAuthOnlyStudent} from '../_lib/staffOidcAuthOnlyM144A4.js';
import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { requireAdminSession } from '../_lib/adminAuth.js';
import {staffStudentPreviewCutoverRequested,executePreviewStaffStudentMutation}
  from '../_lib/staffStudentPreviewCutover.js';
import {staffStudentMutationCandidateRequested,executePreviewStaffStudentM127Mutation}
  from '../_lib/staffStudentMutationM127.js';
import {staffStudentReadCandidateRequested,executePreviewStaffStudentM128Read}
  from '../_lib/staffStudentReadM128.js';
import {staffStudentListCandidateRequested,executePreviewStaffStudentM129List}
  from '../_lib/staffStudentListM129.js';
import { AdminStudentError, listAdminStudents } from '../_lib/adminStudents.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';
import {studentWriteBarrierAllows,studentWriteBarrierRequested,denyStudentWrite} from '../_lib/studentWriteBarrierM136.js';

function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, message, error: { code } });
}

export default async function handler(req,res,{env=process.env}={}){
  if(denyAuthOnlyStudent(res,env))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
  }
  // POST has no shared-admin fallback, even when ALL Preview flags are unset.
  if (req.method === 'POST') {
    if (!studentWriteBarrierAllows()) return denyStudentWrite(res);
    return executePreviewStaffStudentMutation(req,res);
  }
  if (studentWriteBarrierRequested() ||
    staffStudentPreviewCutoverRequested() ||
    staffStudentMutationCandidateRequested() ||
    staffStudentReadCandidateRequested() ||
    staffStudentListCandidateRequested() ||
    req.headers?.['x-jg-student-mode']!==undefined) {
    // Default OFF; any nonempty invalid list flag fails closed in M-129.
    if (req.method === 'GET' && staffStudentListCandidateRequested())
      return executePreviewStaffStudentM129List(req,res);
    return executePreviewStaffStudentMutation(req,res);
  }
  if(blockLegacyM143(req,res))return;
  if (!requireAdminSession(req, res)) return;

  if (!await enforceRateLimit(req, res, { scope:'admin-students-read', limit:90 })) return;

  const startedAt = Date.now();
  try {
    const students = await listAdminStudents();
    return res.status(200).json({ success: true, source: 'supabase', students, databaseDurationMs: Date.now() - startedAt });
  } catch (error) {
    if (error instanceof AdminStudentError) {
      return sendError(res, error.status, error.code, error.message);
    }
    logRequestError(context, 'admin_students_failed', error, { databaseDurationMs: Date.now() - startedAt });
    return sendError(res, 503, 'ADMIN_STUDENTS_UNAVAILABLE', 'Data siswa belum dapat diproses.');
  }
}
