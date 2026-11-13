// M-130: default-OFF staff student UI CSRF bootstrap.
// M-134: identity-only student RPC is installed ONLY in disposable Docker fixtures.
// No shared-password admin session, browser-provided role or school migration.
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken}
  from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const PATH='/api/admin/staff-student-bootstrap';
const PINNED_DB='https://jbalmcdlclnipljkurpe.supabase.co';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
const CSRF=/^[A-Za-z0-9_-]{43}$/;
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},
    message:'Akses navigasi siswa staf belum tersedia.',
  });
}
export function staffStudentUiBootstrapRequested(env=process.env){
  return typeof env?.JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE==='string'
    &&env.JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE.length>0;
}
function ready(env){
  if(env?.JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE!=='preview'
    ||env?.JG_STAFF_STUDENT_CUTOVER!=='preview'
    ||env?.JG_STAFF_STUDENT_LIST_MODE!=='preview'
    ||env?.JG_STAFF_STUDENT_READ_MODE!=='preview'
    ||env?.JG_STAFF_STUDENT_MUTATION_MODE!=='preview'
    ||env?.VERCEL_ENV!=='preview'
    ||env?.JG_STAFF_OIDC_MODE!=='preview'
    ||env?.SUPABASE_URL!==PINNED_DB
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
    return u.protocol==='https:'
      &&u.origin===env.JG_STAFF_STUDENT_ORIGIN
      &&u.username===''&&u.password===''&&u.pathname==='/'
      &&u.search===''&&u.hash==='';
  }catch{return false;}
}
function validRequest(req,origin){
  try{
    return req?.method==='GET'&&req.url===PATH
      &&req.query&&typeof req.query==='object'
      &&!Array.isArray(req.query)&&Object.keys(req.query).length===0
      &&(req.body===undefined||req.body===null)
      &&req.headers?.['content-type']===undefined
      &&(req.headers?.['content-length']===undefined
        ||req.headers['content-length']==='0')
      &&req.headers?.host===new URL(origin).host
      &&(req.headers?.origin===undefined||req.headers.origin===origin)
      &&req.headers?.['sec-fetch-site']==='same-origin'
      &&req.headers?.['sec-fetch-mode']!=='navigate'
      &&req.headers?.['x-jg-student-mode']==='preview';
  }catch{return false;}
}
function validateProof(proof){
  return proof&&typeof proof==='object'&&!Array.isArray(proof)
    &&Object.keys(proof).sort().join(',')==='actorId,role'
    &&typeof proof.actorId==='string'&&UUID.test(proof.actorId)
    &&proof.role==='academic_admin';
}
export async function executePreviewStaffStudentM130Bootstrap(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site, X-JG-Student-Mode');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  if(!ready(env)||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_STUDENT_UI_DISABLED');
  if(!validRequest(req,env.JG_STAFF_STUDENT_ORIGIN))
    return fail(res,403,'STAFF_STUDENT_BOOTSTRAP_REQUEST_DENIED');
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!SHA.test(digest))
    return fail(res,401,'STAFF_STUDENT_SESSION_DENIED');
  try{
    const allowed=await limiter(req,res,{
      scope:'m130-staff-student-bootstrap',
      limit:60,windowSeconds:60,failClosed:true,
    });
    if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
    }
  }catch{
    if(res.headersSent||res.writableEnded)return;
    return fail(res,503,'STAFF_STUDENT_RATE_UNAVAILABLE');
  }
  // M-134 atomically locks current staff identity/session/auth epoch only.
  // No global master grant, source epoch or scope is conferred by bootstrap.
  // Each student read/write RPC still verifies its own row and category grants.
  let proof;
  try{
    const reply=await rest('rpc/m134_student_bootstrap_for_staff',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({p_session_digest:digest}),timeoutMs:5000,
    });
    if(reply?.status!==200||reply.ok!==true
      ||typeof reply.json!=='function')throw Error('M130_BOOTSTRAP_RPC_FAILED');
    proof=await reply.json();
  }catch{return fail(res,503,'STAFF_STUDENT_BOOTSTRAP_DB_UNAVAILABLE');}
  if(proof===null)return fail(res,401,'STAFF_STUDENT_SESSION_DENIED');
  if(!validateProof(proof))
    return fail(res,503,'STAFF_STUDENT_BOOTSTRAP_REPLY_INVALID');
  let csrfToken;
  try{
    csrfToken=makeStaffSessionCsrfToken(req,{
      secret:env.JG_STAFF_STUDENT_CSRF_SECRET,
    });
    if(!CSRF.test(csrfToken))throw Error('M130_CSRF_INVALID');
  }catch{return fail(res,503,'STAFF_STUDENT_BOOTSTRAP_CSRF_UNAVAILABLE');}
  return res.status(200).json({
    success:true,role:'academic_admin',csrfToken,
  });
}
