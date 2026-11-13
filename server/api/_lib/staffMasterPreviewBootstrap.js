// M-115: staff-scoped Preview read bootstrap (CSRF + master epoch).
// No active individual login is created by this module. Production is denied.
import {staffMasterPreviewEnvironmentReady}
  from './staffMasterPreviewCutover.js';
import {resolveStaffSession,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const BOOTSTRAP_PATH='/api/admin/staff-master-bootstrap';
const DIGEST=/^[a-f0-9]{64}$/;
const CSRF=/^[A-Za-z0-9_-]{43}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ATOMIC_MODE='atomic-preview';
function atomicModeValid(env){
  const mode=env?.JG_STAFF_MASTER_BOOTSTRAP_MODE;
  if(mode===undefined||mode==='')return true; // Preserve inactive M-115.
  return mode===ATOMIC_MODE&&env.JG_STAFF_OIDC_MODE==='preview'
    &&env.JG_STAFF_OIDC_APP_ORIGIN===env.JG_STAFF_MASTER_ORIGIN;
}
function atomicModeRequested(env){
  return env?.JG_STAFF_MASTER_BOOTSTRAP_MODE===ATOMIC_MODE;
}
function validAtomicRow(value){
  if(!value||typeof value!=='object'||Array.isArray(value)
    ||Object.keys(value).sort().join(',')!=='actorId,masterEpoch,role'
    ||value.role!=='academic_admin'
    ||typeof value.actorId!=='string'||!UUID.test(value.actorId)
    ||!Number.isSafeInteger(value.masterEpoch)||value.masterEpoch<0
    ||value.masterEpoch>999999999999999)return null;
  return value;
}
function fail(res,status,code){
  return res.status(status).json({
    success:false,
    message:'Akses master staf belum tersedia.',
    error:{code},
  });
}
function readOriginAllowed(req,expected){
  try{
    const origin=new URL(expected);
    return req?.headers?.['sec-fetch-site']==='same-origin'
      &&req.headers.host===origin.host
      &&(req.headers.origin===undefined||req.headers.origin===expected)
      &&req.headers['sec-fetch-mode']!=='navigate';
  }catch{return false;}
}
async function responseJson(rest,path,options){
  const result=await rest(path,options);
  if(!result||typeof result.status!=='number'
    ||typeof result.json!=='function')throw Error('M115_REST_UNAVAILABLE');
  const data=await result.json().catch(()=>null);
  if(result.status!==200||result.ok!==true)throw Error('M115_DB_UNAVAILABLE');
  return data;
}
function validEpoch(data){
  if(!Array.isArray(data)||data.length!==1)return null;
  const value=data[0]?.revision;
  if(typeof value!=='number'&&typeof value!=='string')return null;
  if(!/^(?:0|[1-9]\d{0,14})$/.test(String(value)))return null;
  const n=Number(value);
  return Number.isSafeInteger(n)?n:null;
}
export async function executePreviewStaffMasterBootstrap(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!staffMasterPreviewEnvironmentReady(env)||!atomicModeValid(env)
    ||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_MASTER_BOOTSTRAP_DISABLED');
  if(req?.method!=='GET'||req?.url!==BOOTSTRAP_PATH){
    if(req?.method!=='GET')res.setHeader('Allow','GET');
    return fail(res,req?.method!=='GET'?405:404,
      'STAFF_MASTER_BOOTSTRAP_ROUTE_DENIED');
  }
  if(!readOriginAllowed(req,env.JG_STAFF_MASTER_ORIGIN))
    return fail(res,403,'STAFF_MASTER_BOOTSTRAP_ORIGIN_DENIED');
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!DIGEST.test(digest))
    return fail(res,401,'STAFF_MASTER_BOOTSTRAP_SESSION_DENIED');
  try{
    const rate=await limiter(req,res,{
      scope:'m115-staff-master-bootstrap',limit:30,windowSeconds:60,
      ...(atomicModeRequested(env)?{failClosed:true}:{}),
    });
    if(rate!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_MASTER_BOOTSTRAP_RATE_UNAVAILABLE');
    }
  }catch{return fail(res,503,'STAFF_MASTER_BOOTSTRAP_RATE_UNAVAILABLE');}
  if(atomicModeRequested(env)){
    // M-121: ONE DB RPC must verify revocable staff identity, hold its
    // lock and read the master epoch inside the same PostgreSQL transaction.
    // The SQL implementation is deliberately not installed in any school DB.
    let value;
    try{
      value=await responseJson(rest,'rpc/m121_master_bootstrap_for_staff',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({p_session_digest:digest}),timeoutMs:5000,
      });
    }catch{return fail(res,503,'STAFF_MASTER_ATOMIC_DB_UNAVAILABLE');}
    if(value===null)return fail(res,401,'STAFF_MASTER_BOOTSTRAP_SESSION_DENIED');
    const checked=validAtomicRow(value);
    if(!checked)return fail(res,503,'STAFF_MASTER_ATOMIC_REPLY_INVALID');
    let csrf;
    try{
      csrf=makeStaffSessionCsrfToken(req,{
        secret:env.JG_STAFF_MASTER_CSRF_SECRET,
      });
      if(!CSRF.test(csrf))throw Error('M121_BAD_CSRF');
    }catch{return fail(res,503,'STAFF_MASTER_ATOMIC_CSRF_UNAVAILABLE');}
    return res.status(200).json({
      success:true,csrfToken:csrf,expectedEpoch:checked.masterEpoch,
      role:'academic_admin',
    });
  }
  const store={
    async resolve(opaqueDigest){
      return responseJson(rest,'rpc/m112_resolve_staff_session',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({p_digest:opaqueDigest}),
        timeoutMs:5000,
      });
    },
  };
  let staff;
  try{staff=await resolveStaffSession(req,{
    store,requiredRole:'academic_admin',
  });}
  catch{return fail(res,503,'STAFF_MASTER_BOOTSTRAP_STAFF_UNAVAILABLE');}
  if(!staff)return fail(res,401,'STAFF_MASTER_BOOTSTRAP_SESSION_DENIED');
  let csrf,epoch;
  try{
    csrf=makeStaffSessionCsrfToken(req,{
      secret:env.JG_STAFF_MASTER_CSRF_SECRET,
    });
    const data=await responseJson(rest,
      'm082_master_epoch?id=eq.1&select=revision',{
        method:'GET',timeoutMs:5000,
      });
    epoch=validEpoch(data);
    if(!CSRF.test(csrf)||epoch===null)
      throw Error('M115_BOOTSTRAP_BAD_RECORD');
  }catch{return fail(res,503,'STAFF_MASTER_BOOTSTRAP_READ_UNAVAILABLE');}
  // Never send opaque bearer, digest, service key or actor database row.
  return res.status(200).json({
    success:true,
    csrfToken:csrf,
    expectedEpoch:epoch,
    role:'academic_admin',
  });
}
