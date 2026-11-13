// M-116: fail-closed Preview-only staff-scoped master list.
// Database RPC is NOT DEPLOYED. Contract requires session + global grant
// verification and source SELECT inside ONE transaction by a narrow owner.
import {staffMasterPreviewEnvironmentReady}
  from './staffMasterPreviewCutover.js';
import {staffSessionDigestFromRequest} from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const ROUTES=Object.freeze({
  '/api/admin/teachers':{resource:'teacher',collection:'teachers'},
  '/api/admin/subjects':{resource:'subject',collection:'subjects'},
});
const SHA=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COLUMNS='code,createdAt,id,isActive,name,updatedAt';
const MAX_ROWS=5000;

function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},
    message:'Daftar master untuk sesi staf belum dapat ditampilkan.',
  });
}
function sameOrigin(req,expected){
  try{
    const url=new URL(expected);
    return req?.headers?.host===url.host
      &&req.headers?.['sec-fetch-site']==='same-origin'
      &&req.headers?.['sec-fetch-mode']!=='navigate'
      &&(req.headers?.origin===undefined
        ||req.headers.origin===expected);
  }catch{return false;}
}
function canonicalRow(row,resource){
  if(!row||typeof row!=='object'||Array.isArray(row)
    ||Object.keys(row).sort().join(',')!==COLUMNS
    ||!UUID.test(String(row.id||''))
    ||typeof row.code!=='string'||row.code.length>60
    ||!SLUG.test(row.code)
    ||typeof row.name!=='string'
    ||row.name!==row.name.trim()
    ||row.name.length<(resource==='teacher'?3:2)
    ||row.name.length>(resource==='teacher'?80:100)
    ||typeof row.isActive!=='boolean'
    ||typeof row.createdAt!=='string'
    ||typeof row.updatedAt!=='string'
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.createdAt)
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.updatedAt)
    ||!Number.isFinite(Date.parse(row.createdAt))
    ||!Number.isFinite(Date.parse(row.updatedAt)))return null;
  return {
    id:row.id,code:row.code,name:row.name,isActive:row.isActive,
    createdAt:row.createdAt,updatedAt:row.updatedAt,
  };
}
function canonicalReply(body,resource){
  if(!body||typeof body!=='object'||Array.isArray(body)
    ||body.success!==true||body.resource!==resource
    ||body.staffRole!=='academic_admin'
    ||!UUID.test(String(body.actorId||''))
    ||!Number.isSafeInteger(body.masterEpoch)
    ||body.masterEpoch<0||!Array.isArray(body.records)
    ||body.records.length>MAX_ROWS)return null;
  const ids=new Set(),codes=new Set(),items=[];
  for(const raw of body.records){
    const row=canonicalRow(raw,resource);
    if(!row||ids.has(row.id.toLowerCase())||codes.has(row.code))
      return null;
    ids.add(row.id.toLowerCase());
    codes.add(row.code);
    items.push(row);
  }
  return items.sort((a,b)=>a.name.localeCompare(b.name,'id'));
}
export async function executePreviewStaffMasterList(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site, X-JG-Staff-Mode');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!staffMasterPreviewEnvironmentReady(env)
    ||typeof rest!=='function'||typeof limiter!=='function')
    return fail(res,503,'STAFF_MASTER_READ_DISABLED');
  if(req?.method!=='GET')
    return fail(res,405,'STAFF_MASTER_READ_METHOD_DENIED');
  if(typeof req.url!=='string'
    ||!Object.hasOwn(ROUTES,req.url))
    return fail(res,404,'STAFF_MASTER_READ_ROUTE_DENIED');
  if(req.headers?.['x-jg-staff-mode']!==undefined
    &&req.headers['x-jg-staff-mode']!=='preview')
    return fail(res,403,'STAFF_MASTER_READ_MODE_DENIED');
  if(!sameOrigin(req,env.JG_STAFF_MASTER_ORIGIN))
    return fail(res,403,'STAFF_MASTER_READ_ORIGIN_DENIED');
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!SHA.test(digest))
    return fail(res,401,'STAFF_MASTER_READ_SESSION_DENIED');
  try{
    const permitted=await limiter(req,res,{
      scope:'m116-staff-master-read',limit:90,windowSeconds:60,
    });
    if(permitted!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_MASTER_READ_RATE_UNAVAILABLE');
    }
  }catch{return fail(res,503,'STAFF_MASTER_READ_RATE_UNAVAILABLE');}
  // Never do separate service_role table GET after preflight; the future
  // RPC must lock/validate revocable staff auth AND source read atomically.
  const target=ROUTES[req.url],startedAt=Date.now();
  let body;
  try{
    const response=await rest('rpc/m116_master_list_for_staff',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        p_session_digest:digest,p_resource:target.resource,
      }),
      timeoutMs:5000,
    });
    if(response?.status!==200||response?.ok!==true
      ||typeof response.json!=='function')
      return fail(res,503,'STAFF_MASTER_READ_DB_UNAVAILABLE');
    body=await response.json();
  }catch{return fail(res,503,'STAFF_MASTER_READ_DB_UNAVAILABLE');}
  const rows=canonicalReply(body,target.resource);
  if(rows===null)
    return fail(res,503,'STAFF_MASTER_READ_INVALID_REPLY');
  return res.status(200).json({
    success:true,source:'supabase',
    [target.collection]:rows,databaseDurationMs:Date.now()-startedAt,
  });
}
