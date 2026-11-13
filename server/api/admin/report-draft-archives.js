import {blockLegacyCleanReports} from '../_lib/cleanReportsM143.js';
import { requireAcademicSession } from '../_lib/academicAuth.js';
import { AcademicDataError } from '../_lib/adminAcademicData.js';
import { createReportDraftArchive, listReportDraftArchivePage } from '../_lib/studentReportDraftArchives.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { browserOriginAllowed, validateJsonWrite } from '../_lib/requestSecurity.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';
import { logAcademicAction } from '../_lib/academicActionAudit.js';

function fail(res,status,code,message){
  return res.status(status).json({success:false,message,error:{code}});
}
export default async function handler(req,res){
  if(blockLegacyCleanReports(req,res))return;
  const context=beginRequest(req,res);
  res.setHeader('Cache-Control','no-store, private');
  if(!['GET','POST'].includes(req.method)){
    res.setHeader('Allow','GET, POST');
    return fail(res,405,'METHOD_NOT_ALLOWED','Metode tidak didukung.');
  }
  if(!requireAcademicSession(req,res))return;
  if(req.method==='POST'){
    if(!browserOriginAllowed(req))return fail(res,403,'ORIGIN_NOT_ALLOWED','Origin tidak diizinkan.');
    const error=validateJsonWrite(req,4096);
    if(error)return fail(res,error.status,error.code,error.message);
  }
  if(!await enforceRateLimit(req,res,{
    scope:req.method==='POST'?'academic-report-draft-create':'academic-report-draft-read',
    limit:req.method==='POST'?8:60,windowSeconds:60,
  }))return;
  if(res.getHeader?.('X-RateLimit-Degraded')==='1')return fail(res,503,'RATE_LIMIT_UNAVAILABLE','Pemeriksaan akses sedang tidak tersedia.');
  try{
    if(req.method==='GET'){
      const page=await listReportDraftArchivePage(
        req.query?.studentId,req.query?.month,req.query?.cursor);
      return res.status(200).json({success:true,...page});
    }
    const body=req.body;
    if(!body || typeof body!=='object' || Array.isArray(body)
      || Object.keys(body).sort().join(',')!=='month,studentId')
      return fail(res,422,'INVALID_INPUT','Pilih siswa dan bulan laporan.');
    const archive=await createReportDraftArchive(body.studentId,body.month);
    logAcademicAction(req,context,'draft_snapshot_create',archive.reused?'reused':'success');
    return res.status(archive.reused?200:201).json({success:true,archive});
  }catch(error){
    if(error instanceof AcademicDataError)return fail(res,error.status,error.code,error.message);
    logRequestError(context,'admin_report_draft_archive_failed',error);
    return fail(res,503,'DRAFT_ARCHIVE_UNAVAILABLE','Arsip draf tidak dapat diproses.');
  }
}
