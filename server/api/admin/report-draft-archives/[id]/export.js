import {blockLegacyCleanReports} from '../../../_lib/cleanReportsM143.js';
import { requireAcademicSession } from '../../../_lib/academicAuth.js';
import { AcademicDataError } from '../../../_lib/adminAcademicData.js';
import { getReportDraftArchive } from '../../../_lib/studentReportDraftArchives.js';
import { buildDraftXlsx } from '../../../_lib/reportDraftXlsx.js';
import { buildDraftPdf } from '../../../_lib/reportDraftPdf.js';
import { enforceRateLimit } from '../../../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../../../_lib/requestContext.js';
import { logAcademicAction } from '../../../_lib/academicActionAudit.js';

function fail(res,status,code,message) {
  return res.status(status).json({success:false,message,error:{code}});
}
export default async function handler(req,res) {
  if(blockLegacyCleanReports(req,res))return;
  const context=beginRequest(req,res);
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET'){
    res.setHeader('Allow','GET');
    return fail(res,405,'METHOD_NOT_ALLOWED','Metode tidak diizinkan.');
  }
  if(!requireAcademicSession(req,res))return;
  const format=req.query?.format;
  if(format!=='xlsx'&&format!=='pdf')return fail(res,422,'FORMAT_INVALID','Format harus pdf atau xlsx.');
  if(!await enforceRateLimit(req,res,{scope:'academic-draft-export',limit:20,windowSeconds:60}))return;
  if(res.getHeader?.('X-RateLimit-Degraded')==='1')return fail(res,503,'RATE_LIMIT_UNAVAILABLE','Pemeriksaan keamanan tidak tersedia.');
  try{
    const archive=await getReportDraftArchive(req.query?.id);
    const buffer=format==='xlsx'?buildDraftXlsx(archive.snapshot):buildDraftPdf(archive.snapshot);
    if(!Buffer.isBuffer(buffer)||buffer.length===0)throw new Error('EXPORT_EMPTY');
    logAcademicAction(req,context,'draft_export','success',{format});
    res.setHeader('Content-Type',format==='xlsx'
      ?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      :'application/pdf');
    res.setHeader('Content-Disposition','attachment; filename="JurnalGenius-DRAF-'+archive.month+'-'+archive.id.slice(0,8)+'.'+format+'"');
    res.setHeader('Content-Length',String(buffer.length));
    return res.status(200).send(buffer);
  }catch(error){
    if(error instanceof AcademicDataError)return fail(res,error.status,error.code,error.message);
    if(error?.message==='DRAFT_ARCHIVE_INTEGRITY_ERROR'){
      logRequestError(context,'admin_draft_report_integrity_rejected',error);
      return fail(res,409,'DRAFT_ARCHIVE_INTEGRITY_ERROR',
        'Integritas arsip tidak valid. Unduhan diblokir; hubungi admin akademik.');
    }
    logRequestError(context,'admin_draft_report_export_failed',error);
    return fail(res,503,'DRAFT_EXPORT_UNAVAILABLE','Berkas draf belum dapat diunduh.');
  }
}
