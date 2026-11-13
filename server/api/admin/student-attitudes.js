import {blockLegacyCleanReports} from '../_lib/cleanReportsM143.js';
import { requireAcademicSession } from '../_lib/academicAuth.js';
import { AcademicDataError, getMonthlyAttitude, saveMonthlyAttitude } from '../_lib/adminAcademicData.js';
import { browserOriginAllowed, validateJsonWrite } from '../_lib/requestSecurity.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';
import { logAcademicAction } from '../_lib/academicActionAudit.js';

function fail(res,status,code,message) {
  return res.status(status).json({ success:false,message,error:{code} });
}
export default async function handler(req,res) {
  if(blockLegacyCleanReports(req,res))return;
  const context = beginRequest(req,res);
  res.setHeader('Cache-Control','no-store');
  if (!['GET','PUT'].includes(req.method)) {
    res.setHeader('Allow','GET, PUT');
    return fail(res,405,'METHOD_NOT_ALLOWED','Metode tidak tersedia.');
  }
  if (!requireAcademicSession(req,res)) return;
  if (req.method==='PUT') {
    if (!browserOriginAllowed(req)) return fail(res,403,'ORIGIN_NOT_ALLOWED','Origin tidak diizinkan.');
    const error=validateJsonWrite(req,4096);
    if (error) return fail(res,error.status,error.code,error.message);
  }
  if (!await enforceRateLimit(req,res,{scope:req.method==='GET'?'academic-attitude-read':'academic-attitude-write',limit:req.method==='GET'?90:25})) return;
  if (res.getHeader?.('X-RateLimit-Degraded')==='1') return fail(res,503,'RATE_LIMIT_UNAVAILABLE','Pemeriksaan batas akses tidak tersedia.');
  try {
    const studentId=req.query?.studentId;
    const month=req.query?.month;
    const attitude=req.method==='GET' ? await getMonthlyAttitude(studentId,month)
      : await saveMonthlyAttitude(studentId,month,req.body);
    if(req.method==='PUT')logAcademicAction(req,context,'academic_attitudes_save','success');
    return res.status(200).json({ success:true, attitude });
  } catch(error) {
    if (error instanceof AcademicDataError) return fail(res,error.status,error.code,error.message);
    logRequestError(context,'admin_academic_attitude_failed',error);
    return fail(res,503,'ACADEMIC_ATTITUDE_UNAVAILABLE','Penilaian sikap belum dapat diproses.');
  }
}
