import {requireAcademicSession} from '../../../_lib/academicAuth.js';
import {beginRequest} from '../../../_lib/requestContext.js';
export default async function handler(req,res){
  beginRequest(req,res);res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({success:false,error:{code:'METHOD_NOT_ALLOWED'}});}
  if(!requireAcademicSession(req,res))return;
  // M-140: no reviewAdminCounselorReport call, RPC, successful audit or fallback.
  return res.status(410).json({success:false,error:{code:'COUNSELOR_REVIEW_RETIRED'},message:'Review admin lama telah dinonaktifkan. Laporan yang dikirim masuk otomatis ke draft orang tua.'});
}
