import {staffDbContractReady,cleanStaffDbContract,staffDbPayload} from './staffDbContractM143.js';
// M-114 Preview-only staged wiring for six active master WRITE routes.
// Not a production activation. All test-only SQL remains inside tests/fixtures.
import {executeDormantStaffMasterMutation} from './staffMasterTransactionBridge.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const PINNED_PREVIEW='https://jbalmcdlclnipljkurpe.supabase.co';
const MODE='preview';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function staffMasterPreviewCutoverRequested(env=process.env){
  // Any nonempty setting enters the safe guarded branch; bad settings NEVER
  // fall back to legacy direct DML. Unset/empty means existing app unchanged.
  return typeof env?.JG_STAFF_MASTER_CUTOVER==='string'
    &&env.JG_STAFF_MASTER_CUTOVER.length>0;
}
function deny(res){
  res.setHeader('Cache-Control','no-store, private');
  return res.status(503).json({
    success:false,
    error:{code:'STAFF_MASTER_PREVIEW_NOT_READY'},
    message:'Penulisan master dengan akun staf belum tersedia.',
  });
}
function previewReady(env){
  if(env?.JG_STAFF_MASTER_CUTOVER!==MODE||
    env.VERCEL_ENV!=='preview'||
    // An OIDC-issued __Host session cannot cross an unrelated app origin.
    (env.JG_STAFF_OIDC_MODE==='preview'&&
      env.JG_STAFF_OIDC_APP_ORIGIN!==env.JG_STAFF_MASTER_ORIGIN)||
    env.SUPABASE_URL!==PINNED_PREVIEW||
    typeof env.SUPABASE_SECRET_KEY!=='string'||
    !((env.SUPABASE_SECRET_KEY.startsWith('sb_secret_')
      &&env.SUPABASE_SECRET_KEY.length>=30)
      ||env.SUPABASE_SECRET_KEY.startsWith('eyJ'))||
    typeof env.JG_STAFF_MASTER_CSRF_SECRET!=='string'||
    env.JG_STAFF_MASTER_CSRF_SECRET.length<32||
    typeof env.JG_STAFF_MASTER_ORIGIN!=='string')
    return false;
  try{
    const expected=new URL(env.JG_STAFF_MASTER_ORIGIN);
    return expected.protocol==='https:'&&
      expected.origin===env.JG_STAFF_MASTER_ORIGIN&&
      expected.username===''&&expected.password===''&&
      expected.pathname==='/'&&expected.search===''&&expected.hash==='';
  }catch{return false;}
}

// M-115: shared preview readiness for the bootstrap GET and write POST/PATCH.
export function staffMasterPreviewEnvironmentReady(env=process.env){
  return previewReady(env);
}

function canonicalIdMatches(req){
  // Vercel dynamic routing must agree with the URL parsed by M-112.
  if(!req?.query||!Object.hasOwn(req.query,'id'))return true;
  const id=req.query.id;
  if(typeof id!=='string'||!UUID.test(id))return false;
  if(typeof req.url!=='string')return false;
  const url=req.url.split('?')[0].split('#')[0];
  return url.endsWith('/'+id)||url.endsWith('/'+id+'/status');
}
async function jsonResponse(rest,path,body){
  const resp=await rest(path,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),
    timeoutMs:5000,
  });
  if(!resp||typeof resp.status!=='number'||
    typeof resp.json!=='function')throw Error('MASTER_PREVIEW_REST_UNAVAILABLE');
  const data=await resp.json().catch(()=>null);
  return {status:resp.status,ok:resp.ok===true,body:data};
}
export async function executePreviewStaffMasterMutation(req,res,{
  env=process.env,rest=supabaseRest,
  limiter=enforceRateLimit,bridge=executeDormantStaffMasterMutation,
}={}){
  // This branch must never call the database on school Production, even
  // if an operator accidentally sets the staging flag there.
  if(!previewReady(env)||!staffDbContractReady(env)||!canonicalIdMatches(req)
    ||typeof rest!=='function'||typeof limiter!=='function'
    ||typeof bridge!=='function')return deny(res);
  const store=Object.freeze({
    async resolve(digest){
      const r=cleanStaffDbContract(env)
        ?await jsonResponse(rest,'rpc/m138_resolve_staff_session',{p_session_digest:digest})
        :await jsonResponse(rest,'rpc/m112_resolve_staff_session',{p_digest:digest});
      if(r.status!==200||!r.ok)
        throw Error('MASTER_PREVIEW_STAFF_UNAVAILABLE');
      return r.body;
    },
  });
  const transactionalMaster=async value=>{
    const r=await jsonResponse(rest,'rpc/m113_master_write_with_row',staffDbPayload(env,{
      p_session_digest:value.sessionDigest,
      p_resource:value.resource,
      p_operation:value.operation,
      p_master_id:value.masterId,
      p_code:value.code,
      p_name:value.name,
      p_active:value.active,
      p_expected_epoch:value.expectedEpoch,
      p_request_id:value.requestId,
      p_hold_ms:0,
    }));
    if([400,409].includes(r.status)&&r.body?.code==='23505')
      return {success:false,code:'MASTER_DUPLICATE'};
    if(r.status!==200||!r.ok)
      throw Error('MASTER_PREVIEW_TRANSACTION_UNAVAILABLE');
    return r.body;
  };
  return bridge(req,res,{
    enabled:true,store,responseShape:'record',
    expectedOrigin:env.JG_STAFF_MASTER_ORIGIN,
    csrfSecret:env.JG_STAFF_MASTER_CSRF_SECRET,
    rateLimiter:limiter,transactionalMaster,
  });
}
