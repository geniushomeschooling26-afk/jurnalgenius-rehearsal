import {blockLegacyCleanReports} from '../../_lib/cleanReportsM143.js';
import { requireAcademicSession } from '../../_lib/academicAuth.js';
import { AcademicDataError } from '../../_lib/adminAcademicData.js';
import { getReportDraftArchive } from '../../_lib/studentReportDraftArchives.js';
import {checkCounselorArchiveFreshness} from '../../_lib/counselorArchiveFreshness.js';
import { enforceRateLimit } from '../../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../../_lib/requestContext.js';

function fail(res,status,code,message){
  return res.status(status).json({success:false,message,error:{code}});
}
export default async function handler(req,res){
  if(blockLegacyCleanReports(req,res))return;
  const context=beginRequest(req,res);
  res.setHeader('Cache-Control','no-store, private');
  if(req.method!=='GET'){
    res.setHeader('Allow','GET');
    return fail(res,405,'METHOD_NOT_ALLOWED','Metode tidak didukung.');
  }
  if(!requireAcademicSession(req,res))return;
  if(req.query?.checkFreshness!==undefined && req.query.checkFreshness!=='1')
    return fail(res,422,'INVALID_INPUT','Pilihan pemeriksaan versi tidak valid.');
  if(!await enforceRateLimit(req,res,{scope:'academic-report-draft-read',limit:60}))return;
  if(res.getHeader?.('X-RateLimit-Degraded')==='1')return fail(res,503,'RATE_LIMIT_UNAVAILABLE','Pemeriksaan akses sedang tidak tersedia.');
  try{
    const archive=await getReportDraftArchive(req.query?.id);
    if(req.query?.checkFreshness==='1'){
      // Verify immutable snapshot integrity before comparing live version.
      const counselorCurrency=await checkCounselorArchiveFreshness(archive);
      const {snapshot,...metadata}=archive;
      return res.status(200).json({success:true,archive:metadata,counselorCurrency});
    }
    return res.status(200).json({success:true,archive});
  }catch(error){
    if(error instanceof AcademicDataError)return fail(res,error.status,error.code,error.message);
    logRequestError(context,'admin_report_draft_open_failed',error);
    return fail(res,503,'DRAFT_ARCHIVE_UNAVAILABLE','Arsip draf belum dapat dibuka.');
  }
}
