import {staffDbContractReady,staffDbPayload} from './staffDbContractM143.js';
// M-128: disposable-only, separately default-OFF scoped student GET+CAS.
// M-128 SQL is a Docker test fixture, NOT a hosted Preview migration.
// Never fall back to legacy direct student SELECT or shared-password auth.
import crypto from 'node:crypto';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken}
  from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const PINNED_PREVIEW='https://jbalmcdlclnipljkurpe.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
const CODE=/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const LEVELS=new Set(['SD','SMP','SMA']);
const CATEGORIES=new Set(['SD','SMP','SMA','Independent']);
const STUDENT_KEYS='category,code,createdAt,displayAll,id,isActive,level,name,updatedAt';

export function staffStudentReadCandidateRequested(env=process.env){
  // Every NONEMPTY value, even a typo, must prevent legacy access.
  return typeof env?.JG_STAFF_STUDENT_READ_MODE==='string'
    &&env.JG_STAFF_STUDENT_READ_MODE.length>0;
}
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},
    message:'Pembacaan data siswa melalui akun staf belum dapat diproses.',
  });
}
function ready(env){
  if(env?.JG_STAFF_STUDENT_READ_MODE!=='preview'
    ||env?.JG_STAFF_STUDENT_CUTOVER!=='preview'
    ||env?.VERCEL_ENV!=='preview'
    ||env?.JG_STAFF_OIDC_MODE!=='preview'
    ||env?.SUPABASE_URL!==PINNED_PREVIEW
    ||typeof env.SUPABASE_SECRET_KEY!=='string'
    ||!((env.SUPABASE_SECRET_KEY.startsWith('sb_secret_')
        &&env.SUPABASE_SECRET_KEY.length>=30)
      ||env.SUPABASE_SECRET_KEY.startsWith('eyJ'))
    ||typeof env.JG_STAFF_STUDENT_CSRF_SECRET!=='string'
    ||env.JG_STAFF_STUDENT_CSRF_SECRET.length<32
    ||typeof env.JG_STAFF_STUDENT_ORIGIN!=='string'
    ||env.JG_STAFF_STUDENT_ORIGIN!==env.JG_STAFF_OIDC_APP_ORIGIN)
    return false;
  try{
    const u=new URL(env.JG_STAFF_STUDENT_ORIGIN);
    return u.protocol==='https:'&&u.origin===env.JG_STAFF_STUDENT_ORIGIN
      &&u.username===''&&u.password===''&&u.pathname==='/'
      &&u.search===''&&u.hash==='';
  }catch{return false;}
}
function targetId(req){
  if(req?.method!=='GET'||typeof req.url!=='string'
    ||!req.query||typeof req.query!=='object'
    ||Array.isArray(req.query)
    ||Object.keys(req.query).join(',')!=='id'
    ||typeof req.query.id!=='string'
    ||!UUID.test(req.query.id)
    ||req.url!=='/api/admin/students/'+req.query.id)
    return null;
  return req.query.id;
}
function sameOrigin(req,origin){
  try{
    return req?.headers?.host===new URL(origin).host
      &&(req.headers?.origin===undefined||req.headers.origin===origin)
      &&req.headers?.['sec-fetch-site']==='same-origin'
      &&req.headers?.['sec-fetch-mode']!=='navigate'
      &&req.headers?.['x-jg-student-mode']==='preview';
  }catch{return false;}
}
function csrfAllowed(req,secret){
  const given=req?.headers?.['x-jg-staff-csrf'];
  if(typeof given!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(given))
    return false;
  try{
    const expected=makeStaffSessionCsrfToken(req,{secret});
    const a=Buffer.from(given,'utf8'),b=Buffer.from(expected,'utf8');
    return a.length===b.length&&crypto.timingSafeEqual(a,b);
  }catch{return false;}
}
function canonicalStudent(row,id){
  if(!row||typeof row!=='object'||Array.isArray(row)
    ||Object.keys(row).sort().join(',')!==STUDENT_KEYS
    ||typeof row.id!=='string'||row.id.toLowerCase()!==id.toLowerCase()
    ||typeof row.code!=='string'||row.code.length>40||!CODE.test(row.code)
    ||typeof row.name!=='string'||row.name.length<2||row.name.length>100
    ||row.name!==row.name.trim().replace(/\s+/g,' ')
    ||/[\x00-\x1f\x7f]/.test(row.name)
    ||!LEVELS.has(row.level)||!CATEGORIES.has(row.category)
    ||(row.category!=='Independent'&&row.level!==row.category)
    ||typeof row.displayAll!=='boolean'||typeof row.isActive!=='boolean'
    ||typeof row.createdAt!=='string'||typeof row.updatedAt!=='string'
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.createdAt)
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.updatedAt)
    ||!Number.isFinite(Date.parse(row.createdAt))
    ||!Number.isFinite(Date.parse(row.updatedAt)))return null;
  return Object.freeze({...row});
}
function validReply(reply,id){
  if(!reply||typeof reply!=='object'||Array.isArray(reply)
    ||reply.success!==true||typeof reply.studentId!=='string'
    ||reply.studentId.toLowerCase()!==id.toLowerCase()
    ||!UUID.test(String(reply.actorId||''))
    ||!Number.isSafeInteger(reply.masterEpoch)||reply.masterEpoch<0
    ||!Number.isSafeInteger(reply.gateRevision)||reply.gateRevision<0)
    return null;
  const student=canonicalStudent(reply.studentRecord,id);
  if(!student)return null;
  return {student,expectedRevision:reply.gateRevision};
}
async function scopedRpc(rest,payload){
  const response=await rest('rpc/m128_scoped_student_read',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),timeoutMs:5000,
  });
  if(!response||response.status!==200||response.ok!==true
    ||typeof response.json!=='function')return null;
  return response.json();
}
export async function executePreviewStaffStudentM128Read(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site, X-JG-Student-Mode');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!ready(env)||!staffDbContractReady(env)||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_STUDENT_READ_NOT_READY');
  const id=targetId(req);
  if(!id)return fail(res,403,'STAFF_STUDENT_ROUTE_DENIED');
  if(!sameOrigin(req,env.JG_STAFF_STUDENT_ORIGIN))
    return fail(res,403,'STAFF_STUDENT_ORIGIN_DENIED');
  // GET is strictly bodyless and has no query filters, pagination or
  // untrusted student scope input beyond the exact route UUID.
  if((req.body!==undefined&&req.body!==null)
    ||(req.headers?.['content-length']!==undefined
       &&req.headers['content-length']!=='0')
    ||req.headers?.['content-type']!==undefined)
    return fail(res,422,'STAFF_STUDENT_INPUT_DENIED');
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!SHA.test(digest))
    return fail(res,401,'STAFF_STUDENT_SESSION_DENIED');
  if(!csrfAllowed(req,env.JG_STAFF_STUDENT_CSRF_SECRET))
    return fail(res,403,'STAFF_STUDENT_CSRF_DENIED');
  try{
    const allowed=await limiter(req,res,{
      scope:'m128-staff-student-read',limit:90,windowSeconds:60,failClosed:true,
    });
    if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
    }
  }catch{
    if(res.headersSent||res.writableEnded)return;
    return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
  }
  const started=Date.now();let reply;
  try{
    reply=await scopedRpc(rest,staffDbPayload(env,{
      p_session_digest:digest,p_student_id:id,p_hold_ms:0,
    }));
  }catch{return fail(res,503,'STAFF_STUDENT_DB_UNAVAILABLE');}
  if(reply?.success===false){
    if(['STAFF_SCOPE_DENIED','STAFF_CATEGORY_DENIED'].includes(reply.code))
      return fail(res,403,'STAFF_STUDENT_SCOPE_DENIED');
    if(reply.code==='STUDENT_NOT_FOUND')
      return fail(res,404,'STUDENT_NOT_FOUND');
    if(reply.code==='INVALID_INPUT')
      return fail(res,422,'STAFF_STUDENT_INPUT_DENIED');
  }
  const value=validReply(reply,id);
  if(!value)return fail(res,503,'STAFF_STUDENT_INVALID_REPLY');
  return res.status(200).json({
    success:true,source:'supabase',student:value.student,
    expectedRevision:value.expectedRevision,
    databaseDurationMs:Date.now()-started,
  });
}
