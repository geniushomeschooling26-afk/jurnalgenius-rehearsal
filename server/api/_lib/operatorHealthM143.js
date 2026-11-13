// M-143E3C4B: default-OFF operator facade; no raw health or legacy fallback.
import crypto from 'node:crypto';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken} from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
const PATH='/api/admin/operator-health',TOKEN=/^[A-Za-z0-9_-]{43}$/;
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),exact=(v,k)=>obj(v)&&Object.keys(v).sort().join(',')===k;
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const counts=['activeWorkers','reservedSlots','sourceJournals','missingCurrentJobs','pendingCurrent','retryCurrent','leasedCurrent','expiredCurrentLeases','deliveredCurrent','claimableCurrent','oldestOutstandingSeconds','supersededJobs','futureJobs'];
const flags=['deliveryEnabled','destinationConfigured','allocationConsistent'];
const fields=['schema','status','capacity','usedSlots','remainingSlots',...counts,...flags].sort().join(',');
export function validOperatorHealth(h){
 if(!exact(h,fields)||h.schema!=='jg-sheet-operator-health-v1'||h.capacity!==500||!counts.every(k=>integer(h[k]))||!flags.every(k=>typeof h[k]==='boolean'))return false;
 if(h.destinationConfigured){if(!integer(h.usedSlots)||!integer(h.remainingSlots)||h.usedSlots+h.remainingSlots!==500)return false;}
 else if(h.usedSlots!==null||h.remainingSlots!==null)return false;
 if(h.allocationConsistent!==(h.destinationConfigured?h.usedSlots===h.reservedSlots:h.reservedSlots===0)||h.sourceJournals!==h.missingCurrentJobs+h.pendingCurrent+h.retryCurrent+h.leasedCurrent+h.deliveredCurrent||h.expiredCurrentLeases>h.leasedCurrent||h.claimableCurrent>h.pendingCurrent+h.retryCurrent+h.expiredCurrentLeases)return false;
 const status=h.futureJobs>0||!h.allocationConsistent?'inconsistent':!h.deliveryEnabled?'disabled':!h.destinationConfigured?'unconfigured':h.usedSlots>=500?'capacity_full':h.activeWorkers===0?'no_active_worker':h.missingCurrentJobs>0||h.retryCurrent>0||h.expiredCurrentLeases>0?'degraded':h.pendingCurrent+h.leasedCurrent>0?'backlog':'idle';
 return h.status===status;
}
function config(e){
 if(e.JG_OPERATOR_HEALTH_MODE!=='preview'||e.JG_STAFF_DB_CONTRACT!=='clean-m143'||e.JG_STAFF_OIDC_MODE!=='preview'||e.VERCEL_ENV!=='preview'||e.SUPABASE_URL!=='https://jbalmcdlclnipljkurpe.supabase.co'||!/^sb_secret_.{20,}$/.test(e.SUPABASE_SECRET_KEY||'')||typeof e.JG_OPERATOR_HEALTH_CSRF_SECRET!=='string'||e.JG_OPERATOR_HEALTH_CSRF_SECRET.length<32||e.JG_OPERATOR_HEALTH_ORIGIN!==e.JG_STAFF_OIDC_APP_ORIGIN)return null;
 try{const u=new URL(e.JG_OPERATOR_HEALTH_ORIGIN);return u.protocol==='https:'&&u.origin===e.JG_OPERATOR_HEALTH_ORIGIN?u:null;}catch{return null;}
}
const fail=(r,status,code)=>r.status(status).json({success:false,error:{code},message:'Kesehatan operasional belum dapat diperiksa.'});
export async function executeOperatorHealthM143(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Pragma','no-cache');res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const origin=config(env);if(!origin)return fail(res,503,'OPERATOR_HEALTH_BLOCKED');
 const h=req.headers||{},boot=req.method==='GET'&&req.url===PATH+'/bootstrap',post=req.method==='POST'&&req.url===PATH;
 if((!boot&&!post)||Object.keys(req.query||{}).length||h.host!==origin.host||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'||h['x-jg-operator-health-mode']!=='preview'||(h.origin!==undefined&&h.origin!==origin.origin)||(post&&h.origin!==origin.origin))return fail(res,403,'OPERATOR_ROUTE_DENIED');
 if(boot&&(req.body!=null||h['content-type']!==undefined||(h['content-length']!==undefined&&String(h['content-length'])!=='0')))return fail(res,422,'INVALID_INPUT');
 if(post&&(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||'')||(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>1024))||!exact(req.body,'action')||req.body.action!=='health'))return fail(res,422,'INVALID_INPUT');
 const digest=staffSessionDigestFromRequest(req);if(!digest)return fail(res,401,'OPERATOR_SESSION_DENIED');
 const csrf=()=>makeStaffSessionCsrfToken(req,{secret:'m143:operator-health:'+env.JG_OPERATOR_HEALTH_CSRF_SECRET});
 if(post){const given=h['x-jg-operator-health-csrf'];if(typeof given!=='string'||!TOKEN.test(given)||!crypto.timingSafeEqual(Buffer.from(given),Buffer.from(csrf())))return fail(res,403,'OPERATOR_CSRF_DENIED');}
 try{
  const allowed=await limiter(req,res,{scope:'m143-operator-health-'+(boot?'bootstrap':'read'),limit:20,windowSeconds:60,failClosed:true});
  if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1')return res.headersSent||res.writableEnded?undefined:fail(res,503,'OPERATOR_RATE_UNAVAILABLE');
  const r=await rest('rpc/m143_operator_health',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_digest:digest,p_action:boot?'bootstrap':'health'}),timeoutMs:15000});
  if(r?.status!==200||r.ok!==true)throw Error('RPC');
  const d=await r.json();if(d===null)return fail(res,403,'OPERATOR_SCOPE_DENIED');
  if(boot){if(!exact(d,'success')||d.success!==true)throw Error('DTO');return res.status(200).json({success:true,csrfToken:csrf()});}
  if(!exact(d,'health,success')||d.success!==true||!validOperatorHealth(d.health))throw Error('DTO');
  return res.status(200).json(d);
 }catch{return res.headersSent||res.writableEnded?undefined:fail(res,503,'OPERATOR_HEALTH_UNAVAILABLE');}
}
