import {staffDbContractReady,staffDbPayload} from './staffDbContractM143.js';
// M-127: opt-in, fail-closed PREVIEW-CANDIDATE adapter for M-126 UPDATE/STATUS.
// The referenced RPC is installed ONLY in disposable Docker fixtures.
// This module does not authorize enabling any hosted Preview/Production feature.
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
const UPDATE_KEYS='category,code,displayAll,expectedRevision,level,name';
const STATUS_KEYS='expectedRevision,isActive';
const STUDENT_KEYS='category,code,createdAt,displayAll,id,isActive,level,name,updatedAt';

export function staffStudentMutationCandidateRequested(env=process.env){
  // A misconfigured NONEMPTY flag must prevent legacy direct PATCH fallback.
  return typeof env?.JG_STAFF_STUDENT_MUTATION_MODE==='string'
    &&env.JG_STAFF_STUDENT_MUTATION_MODE.length>0;
}
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},
    message:'Perubahan data siswa melalui akun staf belum dapat diproses.',
  });
}
function ready(env){
  if(env?.JG_STAFF_STUDENT_MUTATION_MODE!=='preview'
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
function route(req){
  if(req?.method!=='PATCH'||typeof req.url!=='string'
    ||!req.query||typeof req.query!=='object'
    ||Array.isArray(req.query)
    ||Object.keys(req.query).join(',')!=='id'
    ||typeof req.query.id!=='string'
    ||!UUID.test(req.query.id))return null;
  const id=req.query.id;
  if(req.url==='/api/admin/students/'+id)return {id,action:'update'};
  if(req.url==='/api/admin/students/'+id+'/status')
    return {id,action:'status'};
  return null;
}
function valueFrom(req,action){
  if(!req?.body||typeof req.body!=='object'||Array.isArray(req.body))
    return null;
  const keys=Object.keys(req.body).sort().join(',');
  if(keys!==(action==='update'?UPDATE_KEYS:STATUS_KEYS))return null;
  const rev=req.body.expectedRevision;
  if(!Number.isSafeInteger(rev)||rev<0||rev===Number.MAX_SAFE_INTEGER)
    return null;
  if(action==='status'){
    if(typeof req.body.isActive!=='boolean')return null;
    return {expectedRevision:rev,isActive:req.body.isActive};
  }
  const {code,name,level,category,displayAll}=req.body;
  if(typeof name!=='string'||name.length<2||name.length>100
    ||name!==name.trim().replace(/\s+/g,' ')
    ||/[\x00-\x1f\x7f]/.test(name)
    ||typeof code!=='string'||code.length<1||code.length>40
    ||!CODE.test(code)||!LEVELS.has(level)||!CATEGORIES.has(category)
    ||(category!=='Independent'&&level!==category)
    ||typeof displayAll!=='boolean')return null;
  return {code,name,level,category,displayAll,expectedRevision:rev};
}
function canonicalRow(row,id,action,value){
  if(!row||typeof row!=='object'||Array.isArray(row)
    ||Object.keys(row).sort().join(',')!==STUDENT_KEYS
    ||typeof row.id!=='string'||row.id.toLowerCase()!==id.toLowerCase()
    ||typeof row.code!=='string'||!CODE.test(row.code)
    ||typeof row.name!=='string'||row.name.length<2||row.name.length>100
    ||!LEVELS.has(row.level)||!CATEGORIES.has(row.category)
    ||(row.category!=='Independent'&&row.level!==row.category)
    ||typeof row.displayAll!=='boolean'||typeof row.isActive!=='boolean'
    ||typeof row.createdAt!=='string'||typeof row.updatedAt!=='string'
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.createdAt)
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.updatedAt)
    ||!Number.isFinite(Date.parse(row.createdAt))
    ||!Number.isFinite(Date.parse(row.updatedAt)))return null;
  if(action==='update'){
    for(const key of ['code','name','level','category','displayAll'])
      if(row[key]!==value[key])return null;
  }else if(row.isActive!==value.isActive)return null;
  return Object.freeze({...row});
}
function validatedReply(body,id,action,value){
  if(!body||typeof body!=='object'||Array.isArray(body)
    ||body.success!==true||typeof body.studentId!=='string'
    ||body.studentId.toLowerCase()!==id.toLowerCase()
    ||!UUID.test(String(body.actorId||''))
    ||body.action!==action||!Number.isSafeInteger(body.masterEpoch)
    ||body.masterEpoch<0||!Number.isSafeInteger(body.gateRevision)
    ||body.gateRevision!==value.expectedRevision+1)return null;
  return canonicalRow(body.studentRecord,id,action,value);
}
async function callRpc(rest,payload){
  const response=await rest('rpc/m126_guarded_student_mutate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),timeoutMs:5000,
  });
  if(!response||typeof response.json!=='function')return null;
  const body=await response.json();
  if(response.status===409&&body?.code==='23505')
    return {success:false,code:'AUDIT_CONFLICT'};
  if(response.status!==200||response.ok!==true)return null;
  return body;
}

export async function executePreviewStaffStudentM127Mutation(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site, X-JG-Student-Mode');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!ready(env)||!staffDbContractReady(env)||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_STUDENT_MUTATION_NOT_READY');
  const target=route(req);
  if(!target)return fail(res,403,'STAFF_STUDENT_ROUTE_DENIED');
  if(!sameOrigin(req,env.JG_STAFF_STUDENT_ORIGIN))
    return fail(res,403,'STAFF_STUDENT_ORIGIN_DENIED');
  if(typeof req.headers?.['content-type']!=='string'
    ||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i
      .test(req.headers['content-type']))
    return fail(res,415,'STAFF_STUDENT_CONTENT_TYPE_DENIED');
  const rawLength=req.headers?.['content-length'];
  if(rawLength!==undefined&&(!/^[0-9]+$/.test(String(rawLength))
    ||Number(rawLength)>16*1024))
    return fail(res,413,'STAFF_STUDENT_PAYLOAD_DENIED');
  const value=valueFrom(req,target.action);
  if(!value)return fail(res,422,'STAFF_STUDENT_INPUT_DENIED');
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!SHA.test(digest))
    return fail(res,401,'STAFF_STUDENT_SESSION_DENIED');
  if(!csrfAllowed(req,env.JG_STAFF_STUDENT_CSRF_SECRET))
    return fail(res,403,'STAFF_STUDENT_CSRF_DENIED');
  try{
    const allowed=await limiter(req,res,{
      scope:'m127-staff-student-'+target.action,limit:30,windowSeconds:60,failClosed:true,
    });
    if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
    }
  }catch{
    if(res.headersSent||res.writableEnded)return;
    return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
  }
  // Never read or PATCH students via REST. M-126 must own the staff/session,
  // scope, epoch, gate CAS, identity reservation, source and immutable audit.
  const payload={
    p_session_digest:digest,p_student_id:target.id,
    p_action:target.action,p_code:target.action==='update'?value.code:null,
    p_name:target.action==='update'?value.name:null,
    p_level:target.action==='update'?value.level:null,
    p_category:target.action==='update'?value.category:null,
    p_display_all:target.action==='update'?value.displayAll:null,
    p_is_active:target.action==='status'?value.isActive:null,
    p_expected_revision:value.expectedRevision,
    p_request_id:'m127-'+crypto.randomUUID(),p_hold_ms:0,
  };
  const started=Date.now();let body;
  try{body=await callRpc(rest,staffDbPayload(env,payload));}
  catch{return fail(res,503,'STAFF_STUDENT_DB_UNAVAILABLE');}
  if(body?.success===false){
    if(['STAFF_SCOPE_DENIED','STAFF_CATEGORY_DENIED'].includes(body.code))
      return fail(res,403,'STAFF_STUDENT_SCOPE_DENIED');
    if(body.code==='INVALID_INPUT')
      return fail(res,422,'STAFF_STUDENT_INPUT_DENIED');
    if(body.code==='STUDENT_NOT_FOUND')
      return fail(res,404,'STUDENT_NOT_FOUND');
    if(body.code==='STUDENT_DUPLICATE')
      return fail(res,409,'STUDENT_DUPLICATE');
    if(['STALE_REVISION','NO_CHANGE','AUDIT_CONFLICT'].includes(body.code))
      return fail(res,409,'STUDENT_REVISION_CONFLICT');
  }
  const student=validatedReply(body,target.id,target.action,value);
  if(!student)return fail(res,503,'STAFF_STUDENT_INVALID_REPLY');
  return res.status(200).json({
    success:true,source:'supabase',student,
    databaseDurationMs:Date.now()-started,
  });
}
