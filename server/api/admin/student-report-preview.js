import {blockLegacyCleanReports} from '../_lib/cleanReportsM143.js';
import { requireAcademicSession } from '../_lib/academicAuth.js';
import { AcademicDataError } from '../_lib/adminAcademicData.js';
import { getMonthlyStudentPreview } from '../_lib/studentMonthlyPreview.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';

function fail(res,status,code,message) {
  return res.status(status).json({ success:false, message, error:{code} });
}

export default async function handler(req,res) {
  if(blockLegacyCleanReports(req,res))return;
  const context=beginRequest(req,res);
  res.setHeader('Cache-Control','no-store, private');
  if (req.method!=='GET') {
    res.setHeader('Allow','GET');
    return fail(res,405,'METHOD_NOT_ALLOWED','Metode tidak diizinkan.');
  }
  if (!requireAcademicSession(req,res)) return;
  if (!await enforceRateLimit(req,res,{scope:'admin-student-report-preview',limit:60})) return;
  if (res.getHeader?.('X-RateLimit-Degraded')==='1') {
    return fail(res,503,'RATE_LIMIT_UNAVAILABLE','Pemeriksaan keamanan sementara tidak tersedia.');
  }
  try {
    const preview=await getMonthlyStudentPreview(req.query?.studentId,req.query?.month);
    if (!preview) return fail(res,404,'STUDENT_NOT_FOUND','Siswa tidak ditemukan.');
    return res.status(200).json({success:true,preview});
  } catch(error) {
    if (error instanceof AcademicDataError) return fail(res,error.status,error.code,error.message);
    logRequestError(context,'admin_monthly_student_preview_failed',error);
    return fail(res,503,'STUDENT_REPORT_PREVIEW_UNAVAILABLE','Pratinjau laporan belum dapat dimuat.');
  }
}
