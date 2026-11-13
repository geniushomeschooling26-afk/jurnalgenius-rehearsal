import {staffDbContractReady,staffDbPayload} from './staffDbContractM143.js';
// M-125: dormant-by-default, Preview-only staff student CREATE bridge.
// M-124 SQL and its M-125 row wrapper are disposable Docker proofs,
// NOT deployed to school/staging. GET/UPDATE/STATUS intentionally fail closed.
import crypto from 'node:crypto';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken}
  from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const PINNED_PREVIEW='https://jbalmcdlclnipljkurpe.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
const CODE=/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const KEYS='category,code,displayAll,level,name';
const STUDENT_KEYS='category,code,createdAt,displayAll,id,isActive,level,name,updatedAt';
const LEVELS=new Set(['SD','SMP','SMA']);
const CATEGORIES=new Set(['SD','SMP','SMA','Independent']);

export function staffStudentPreviewCutoverRequested(env=process.env){
  // Any nonempty value enters this branch, including invalid values.
  // Invalid config or mode never silently falls back to legacy direct DML.
  return typeof env?.JG_STAFF_STUDENT_CUTOVER==='string'
    &&env.JG_STAFF_STUDENT_CUTOVER.length>0;
}
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},
    message:'Akses data siswa dengan akun staf belum tersedia.',
  });
}
function ready(env){
  if(env?.JG_STAFF_STUDENT_CUTOVER!=='preview'
    ||env.VERCEL_ENV!=='preview'
    ||env.JG_STAFF_OIDC_MODE!=='preview'
    ||env.SUPABASE_URL!==PINNED_PREVIEW
    ||typeof env.SUPABASE_SECRET_KEY!=='string'
    ||!((env.SUPABASE_SECRET_KEY.startsWith('sb_secret_')
        &&env.SUPABASE_SECRET_KEY.length>=30)
      ||env.SUPABASE_SECRET_KEY.startsWith('eyJ'))
    ||typeof env.JG_STAFF_STUDENT_CSRF_SECRET!=='string'
    ||env.JG_STAFF_STUDENT_CSRF_SECRET.length<32
    ||typeof env.JG_STAFF_STUDENT_ORIGIN!=='string'
    ||env.JG_STAFF_OIDC_APP_ORIGIN!==env.JG_STAFF_STUDENT_ORIGIN)
    return false;
  try{
    const url=new URL(env.JG_STAFF_STUDENT_ORIGIN);
    return url.protocol==='https:'
      &&url.origin===env.JG_STAFF_STUDENT_ORIGIN
      &&url.username===''&&url.password===''&&url.pathname==='/'
      &&url.search===''&&url.hash==='';
  }catch{return false;}
}
function sameOrigin(req,origin){
  try{
    return req?.headers?.host===new URL(origin).host
      &&req.headers?.origin===origin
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
function validCreate(req){
  if(!req?.body||typeof req.body!=='object'||Array.isArray(req.body)
    ||Object.keys(req.body).sort().join(',')!==KEYS)return null;
  const {name,code,level,category,displayAll}=req.body;
  if(typeof name!=='string'||name.length<2||name.length>100
    ||name!==name.trim().replace(/\s+/g,' ')
    ||/[\x00-\x1f\x7f]/.test(name)
    ||typeof code!=='string'||code.length<1||code.length>40
    ||!CODE.test(code)||!LEVELS.has(level)||!CATEGORIES.has(category)
    ||(category!=='Independent'&&level!==category)
    ||typeof displayAll!=='boolean')return null;
  return {name,code,level,category,displayAll};
}
function canonicalStudent(row,value){
  if(!row||typeof row!=='object'||Array.isArray(row)
    ||Object.keys(row).sort().join(',')!==STUDENT_KEYS
    ||!UUID.test(String(row.id||''))
    ||row.name!==value.name||row.code!==value.code
    ||row.category!==value.category||row.level!==value.level
    ||row.displayAll!==value.displayAll||row.isActive!==true
    ||typeof row.createdAt!=='string'
    ||typeof row.updatedAt!=='string'
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.createdAt)
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.updatedAt)
    ||!Number.isFinite(Date.parse(row.createdAt))
    ||!Number.isFinite(Date.parse(row.updatedAt)))return null;
  return Object.freeze({...row});
}
function validReply(reply,value){
  if(!reply||typeof reply!=='object'||Array.isArray(reply)
    ||reply.success!==true||!UUID.test(String(reply.actorId||''))
    ||!UUID.test(String(reply.studentId||''))
    ||reply.code!==value.code||reply.category!==value.category
    ||!Number.isSafeInteger(reply.masterEpoch)||reply.masterEpoch<0
    ||reply.gateRevision!==0)return null;
  const row=canonicalStudent(reply.studentRecord,value);
  if(!row||reply.studentId.toLowerCase()!==row.id.toLowerCase())
    return null;
  return row;
}
async function rpc(rest,payload){
  const response=await rest('rpc/m125_student_create_with_row',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),timeoutMs:5000,
  });
  if(!response||response.status!==200||response.ok!==true
    ||typeof response.json!=='function')return null;
  return response.json();
}

export async function executePreviewStaffStudentMutation(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site, X-JG-Student-Mode');
  res.setHeader('X-Content-Type-Options','nosniff');
  // No Preview GET, UPDATE or STATUS read/write bridge exists yet. Never
  // allow these calls to fall through to legacy shared-password endpoints.
  if(!ready(env)||!staffDbContractReady(env)||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_STUDENT_PREVIEW_NOT_READY');
  if(req?.method!=='POST'||req?.url!=='/api/admin/students')
    return fail(res,503,'STAFF_STUDENT_OPERATION_NOT_READY');
  if(req?.query&&Object.keys(req.query).length!==0)
    return fail(res,403,'STAFF_STUDENT_ROUTE_DENIED');
  if(!sameOrigin(req,env.JG_STAFF_STUDENT_ORIGIN))
    return fail(res,403,'STAFF_STUDENT_ORIGIN_DENIED');
  const type=req.headers?.['content-type'];
  if(typeof type!=='string'
    ||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))
    return fail(res,415,'STAFF_STUDENT_CONTENT_TYPE_DENIED');
  const rawLength=req.headers?.['content-length'];
  if(rawLength!==undefined
    &&(!/^[0-9]+$/.test(String(rawLength))
      ||Number(rawLength)>16*1024))
    return fail(res,413,'STAFF_STUDENT_PAYLOAD_DENIED');
  const value=validCreate(req);
  if(!value)return fail(res,422,'STAFF_STUDENT_INPUT_DENIED');
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!SHA.test(digest))
    return fail(res,401,'STAFF_STUDENT_SESSION_DENIED');
  if(!csrfAllowed(req,env.JG_STAFF_STUDENT_CSRF_SECRET))
    return fail(res,403,'STAFF_STUDENT_CSRF_DENIED');
  try{
    const allowed=await limiter(req,res,{
      scope:'m125-staff-student-create',limit:30,windowSeconds:60,failClosed:true,
    });
    if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
    }
  }catch{
    if(res.headersSent||res.writableEnded)return;
    return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
  }

  // Never read/POST the students table directly. The single DB function
  // must recheck session, role, category grant, epoch and identity reservation
  // IN THE SAME transaction as student+gate+audit INSERT.
  const startedAt=Date.now();
  let body;
  try{
    body=await rpc(rest,staffDbPayload(env,{
      p_session_digest:digest,p_code:value.code,p_name:value.name,
      p_level:value.level,p_category:value.category,
      p_display_all:value.displayAll,
      p_request_id:'m125-'+crypto.randomUUID(),p_hold_ms:0,
    }));
  }catch{return fail(res,503,'STAFF_STUDENT_DB_UNAVAILABLE');}
  if(body?.success===false&&body.code==='STUDENT_DUPLICATE')
    return fail(res,409,'STUDENT_DUPLICATE');
  if(body?.success===false&&body.code==='INVALID_INPUT')
    return fail(res,422,'STAFF_STUDENT_INPUT_DENIED');
  if(body?.success===false&&body.code==='STAFF_CREATE_DENIED')
    return fail(res,403,'STAFF_STUDENT_SCOPE_DENIED');
  const student=validReply(body,value);
  if(!student)return fail(res,503,'STAFF_STUDENT_INVALID_REPLY');
  return res.status(201).json({
    success:true,source:'supabase',student,
    databaseDurationMs:Date.now()-startedAt,
  });
}
