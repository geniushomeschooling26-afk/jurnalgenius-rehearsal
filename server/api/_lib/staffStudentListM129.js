import {staffDbContractReady,staffDbPayload} from './staffDbContractM143.js';
// M-129: separately default-OFF staff list with bounded UUID keyset.
// SQL fixture lives ONLY in disposable Docker; no hosted Preview activation.
import crypto from 'node:crypto';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken}
  from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const PINNED_PREVIEW='https://jbalmcdlclnipljkurpe.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const CODE=/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const LEVELS=new Set(['SD','SMP','SMA']);
const CATEGORIES=new Set(['SD','SMP','SMA','Independent']);
const PAGE_SIZE=/^(?:[1-9]|[1-4][0-9]|50)$/;
const ROW_KEYS='category,code,expectedRevision,id,isActive,level,name';
const REPLY_KEYS='actorId,hasMore,masterEpoch,nextCursor,records,success';

export function staffStudentListCandidateRequested(env=process.env){
  // Bad nonempty flag must also stop default legacy list fallthrough.
  return typeof env?.JG_STAFF_STUDENT_LIST_MODE==='string'
    &&env.JG_STAFF_STUDENT_LIST_MODE.length>0;
}
function fail(res,status,code){
  return res.status(status).json({success:false,error:{code},
    message:'Daftar siswa untuk akun staf belum dapat diproses.'});
}
function ready(env){
  if(env?.JG_STAFF_STUDENT_LIST_MODE!=='preview'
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
function pageInput(req){
  if(req?.method!=='GET'||typeof req.url!=='string'
    ||!req.query||typeof req.query!=='object'||Array.isArray(req.query))
    return null;
  const keys=Object.keys(req.query).sort().join(',');
  if(keys!=='limit'&&keys!=='cursor,limit')return null;
  const limit=req.query.limit,cursor=req.query.cursor??null;
  if(typeof limit!=='string'||!PAGE_SIZE.test(limit)
    ||(cursor!==null&&(typeof cursor!=='string'||!UUID.test(cursor))))
    return null;
  const expected='/api/admin/students?limit='+limit+
    (cursor!==null?'&cursor='+cursor:'');
  if(req.url!==expected)return null;
  return {limit:Number(limit),cursor};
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
function canonicalRow(row){
  return row&&typeof row==='object'&&!Array.isArray(row)
    &&Object.keys(row).sort().join(',')===ROW_KEYS
    &&typeof row.id==='string'&&UUID.test(row.id)
    &&typeof row.code==='string'&&row.code.length<=40&&CODE.test(row.code)
    &&typeof row.name==='string'&&row.name.length>=2&&row.name.length<=100
    &&row.name===row.name.trim().replace(/\s+/g,' ')
    &&!/[\x00-\x1f\x7f]/.test(row.name)
    &&LEVELS.has(row.level)&&CATEGORIES.has(row.category)
    &&(row.category==='Independent'||row.level===row.category)
    &&typeof row.isActive==='boolean'
    &&Number.isSafeInteger(row.expectedRevision)&&row.expectedRevision>=0;
}
function validatedReply(reply,input){
  if(!reply||typeof reply!=='object'||Array.isArray(reply)
    ||Object.keys(reply).sort().join(',')!==REPLY_KEYS
    ||reply.success!==true||typeof reply.actorId!=='string'
    ||!UUID.test(reply.actorId)
    ||!Number.isSafeInteger(reply.masterEpoch)||reply.masterEpoch<0
    ||!Array.isArray(reply.records)||reply.records.length>input.limit
    ||typeof reply.hasMore!=='boolean'
    ||(reply.hasMore&&reply.records.length!==input.limit)
    ||(reply.hasMore&&typeof reply.nextCursor!=='string')
    ||(!reply.hasMore&&reply.nextCursor!==null))return null;
  let previous=input.cursor;
  for(const row of reply.records){
    if(!canonicalRow(row)||(previous!==null&&row.id<=previous))
      return null;
    previous=row.id;
  }
  if(reply.hasMore&&reply.nextCursor!==previous)return null;
  return {students:reply.records.map(row=>({...row})),
    hasMore:reply.hasMore,nextCursor:reply.nextCursor};
}
async function scopedRpc(rest,payload){
  const result=await rest('rpc/m129_scoped_student_list',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),timeoutMs:5000,
  });
  if(!result||result.status!==200||result.ok!==true
    ||typeof result.json!=='function')return null;
  return result.json();
}

export async function executePreviewStaffStudentM129List(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site, X-JG-Student-Mode');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!ready(env)||!staffDbContractReady(env)||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_STUDENT_LIST_NOT_READY');
  const input=pageInput(req);
  if(!input)return fail(res,422,'STAFF_STUDENT_PAGE_INVALID');
  if(!sameOrigin(req,env.JG_STAFF_STUDENT_ORIGIN))
    return fail(res,403,'STAFF_STUDENT_ORIGIN_DENIED');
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
      scope:'m129-staff-student-list',limit:60,windowSeconds:60,failClosed:true,
    });
    if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
    }
  }catch{
    if(res.headersSent||res.writableEnded)return;
    return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
  }
  const started=Date.now();let body;
  try{
    body=await scopedRpc(rest,staffDbPayload(env,{
      p_session_digest:digest,p_cursor:input.cursor,
      p_page_size:input.limit,p_hold_ms:0,
    }));
  }catch{return fail(res,503,'STAFF_STUDENT_DB_UNAVAILABLE');}
  if(body?.success===false){
    if(['STAFF_SCOPE_DENIED','STAFF_SCOPE_CHANGED'].includes(body.code))
      return fail(res,403,'STAFF_STUDENT_SCOPE_DENIED');
    if(body.code==='INVALID_INPUT')
      return fail(res,422,'STAFF_STUDENT_PAGE_INVALID');
  }
  const result=validatedReply(body,input);
  if(!result)return fail(res,503,'STAFF_STUDENT_INVALID_REPLY');
  return res.status(200).json({success:true,source:'supabase',
    students:result.students,hasMore:result.hasMore,
    nextCursor:result.nextCursor,databaseDurationMs:Date.now()-started});
}
