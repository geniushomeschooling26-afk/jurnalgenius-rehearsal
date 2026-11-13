import {blockLegacyM143} from '../_lib/legacyClosureM143.js';
import { hasValidAdminSession } from '../_lib/adminSession.js';
import { verifyAdminPassword } from '../_lib/adminPassword.js';
import { academicSessionCookie, clearAcademicCookie, hasAcademicSession } from '../_lib/academicAuth.js';
import { browserOriginAllowed, validateJsonWrite } from '../_lib/requestSecurity.js';
import { enforceRateLimit } from '../_lib/rateLimit.js';
import { beginRequest, logRequestError } from '../_lib/requestContext.js';

function fail(res,status,code,message) {
  return res.status(status).json({success:false,message,error:{code}});
}
export default async function handler(req,res) {
  if(blockLegacyM143(req,res))return;
  const context=beginRequest(req,res);
  res.setHeader('Cache-Control','no-store, private');
  if(!['GET','POST','DELETE'].includes(req.method)) {
    res.setHeader('Allow','GET, POST, DELETE');
    return fail(res,405,'METHOD_NOT_ALLOWED','Metode tidak didukung.');
  }
  if(!hasValidAdminSession(req))return fail(res,401,'ADMIN_UNAUTHORIZED','Sesi admin tidak valid.');
  if(req.method==='GET') {
    return res.status(200).json({success:true,authenticated:hasAcademicSession(req)});
  }
  if(!browserOriginAllowed(req))return fail(res,403,'ORIGIN_NOT_ALLOWED','Origin tidak diizinkan.');
  if(req.method==='DELETE') {
    res.setHeader('Set-Cookie',clearAcademicCookie(req));
    return res.status(200).json({success:true,authenticated:false});
  }
  const bad=validateJsonWrite(req,4096);
  if(bad)return fail(res,bad.status,bad.code,bad.message);
  if(!await enforceRateLimit(req,res,{scope:'academic-admin-login',limit:5,windowSeconds:900}))return;
  if(res.getHeader?.('X-RateLimit-Degraded')==='1') {
    return fail(res,503,'AUTH_RATE_LIMIT_UNAVAILABLE','Pengaman login akademik belum tersedia.');
  }
  const password=typeof req.body?.password==='string'?req.body.password:'';
  if(!password||password.length>200)return fail(res,422,'PASSWORD_INVALID','Masukkan password akademik.');
  try {
    const hash=String(process.env.ACADEMIC_ADMIN_PASSWORD_HASH||'').trim();
    if(!hash || !process.env.ACADEMIC_ADMIN_SESSION_SECRET)throw new Error('ACADEMIC_AUTH_NOT_CONFIGURED');
    if(!verifyAdminPassword(password,hash))
      return fail(res,401,'ACADEMIC_CREDENTIALS_INVALID','Password akademik salah.');
    res.setHeader('Set-Cookie',academicSessionCookie(req));
    return res.status(200).json({success:true,authenticated:true});
  }catch(error){
    logRequestError(context,'academic_login_failed',error);
    return fail(res,503,'ACADEMIC_LOGIN_UNAVAILABLE','Login akademik belum tersedia.');
  }
}
