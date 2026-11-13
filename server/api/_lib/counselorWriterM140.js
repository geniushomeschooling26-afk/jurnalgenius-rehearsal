// M-140 independent counselor-only write candidate. No legacy identity fallback.
import crypto from 'node:crypto';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
import {validateCounselorWrite} from './counselorReports.js';
const PINNED_PREVIEW='https://jbalmcdlclnipljkurpe.supabase.co';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const COUNSELOR_WRITE_COOKIE='__Host-jg_counselor_write_session';
export function counselorWriteDigest(req){
 const items=typeof req?.headers?.cookie==='string'?req.headers.cookie.split(';').map(x=>x.trim()).filter(x=>x.startsWith(COUNSELOR_WRITE_COOKIE+'=')):[];
 if(items.length!==1)return null;
 const token=items[0].slice(COUNSELOR_WRITE_COOKIE.length+1);
 return /^[A-Za-z0-9_-]{43}$/.test(token)?crypto.createHash('sha256').update('jurnalgenius:counselor-write:v1:'+token).digest('hex'):null;
}
export function counselorWriteCsrf(req,secret){
 const digest=counselorWriteDigest(req);
 if(!digest||typeof secret!=='string'||secret.length<32)throw Error('M140_CSRF_UNAVAILABLE');
 return crypto.createHmac('sha256',secret).update('jurnalgenius:counselor-write-csrf:v1:'+digest).digest('base64url');
}
function ready(env){
 if(env?.JG_COUNSELOR_WRITE_MODE!=='preview'||env?.VERCEL_ENV!=='preview'||env?.SUPABASE_URL!==PINNED_PREVIEW
  ||typeof env.SUPABASE_SECRET_KEY!=='string'||!env.SUPABASE_SECRET_KEY.startsWith('sb_secret_')||env.SUPABASE_SECRET_KEY.length<30
  ||typeof env.JG_COUNSELOR_WRITE_CSRF_SECRET!=='string'||env.JG_COUNSELOR_WRITE_CSRF_SECRET.length<32)return false;
 try{const u=new URL(env.JG_COUNSELOR_WRITE_ORIGIN);return u.protocol==='https:'&&u.origin===env.JG_COUNSELOR_WRITE_ORIGIN;}catch{return false;}
}
function fail(res,status,code){
 return res.status(status).json({success:false,error:{code},message:'Penulisan laporan konselor belum dapat diproses.'});
}
function target(req){
 const keys=Object.keys(req.query||{}).sort().join(',');
 if(req.method==='POST'&&req.url==='/api/counselor/reports'&&keys==='')return {action:'create',id:''};
 const id=req.query?.id;
 if(keys!=='id'||typeof id!=='string'||!UUID.test(id))return null;
 if(req.method==='PATCH'&&req.url==='/api/counselor/reports/'+id)return {action:'edit',id};
 if(req.method==='POST'&&req.url==='/api/counselor/reports/'+id+'/submit')return {action:'submit',id};
 return null;
}
function payload(req,t){
 if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))return null;
 const keys=Object.keys(req.body).sort().join(',');
 if(keys!==({create:'behaviorDescription,followUpPlan,month,studentId',edit:'behaviorDescription,expectedVersion,followUpPlan',submit:'expectedVersion'})[t.action])return null;
 try{
  const v=validateCounselorWrite(t.action,req.body,t.id);
  if(t.action==='create'&&(typeof req.body.studentId!=='string'||!UUID.test(req.body.studentId)||typeof req.body.month!=='string'||req.body.month<'0001-01'))return null;
  if(t.action!=='create'&&v.expectedVersion>=2147483647)return null;
  return v;
 }catch{return null;}
}
function canonical(data,t,v){
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join(',')!=='behaviorDescription,followUpPlan,id,month,revisionNote,status,studentId,updatedAt,version'
  ||!UUID.test(String(data.id||''))||!UUID.test(String(data.studentId||''))||typeof data.month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)
  ||data.version!==(t.action==='create'?1:v.expectedVersion+1)||data.status!==(t.action==='submit'?'submitted':'draft')
  ||typeof data.behaviorDescription!=='string'||data.behaviorDescription.length>4000||typeof data.followUpPlan!=='string'||data.followUpPlan.length>4000
  ||typeof data.revisionNote!=='string'||data.revisionNote.length>2000||typeof data.updatedAt!=='string'||!Number.isFinite(Date.parse(data.updatedAt)))return null;
 if(t.action==='create'&&(data.studentId!==v.studentId||data.month!==v.month.slice(0,7)))return null;
 if(t.action!=='create'&&data.id!==t.id)return null;
 if(t.action!=='submit'&&(data.behaviorDescription!==v.behaviorDescription||data.followUpPlan!==v.followUpPlan))return null;
 return data;
}
export async function executeCounselorWriterM140(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');
 if(!ready(env))return fail(res,503,'COUNSELOR_WRITES_BLOCKED');
 const t=target(req);if(!t)return fail(res,403,'COUNSELOR_ROUTE_DENIED');
 const h=req.headers||{};
 if(h.host!==new URL(env.JG_COUNSELOR_WRITE_ORIGIN).host||h.origin!==env.JG_COUNSELOR_WRITE_ORIGIN||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'||h['x-jg-counselor-mode']!=='preview')return fail(res,403,'COUNSELOR_ORIGIN_DENIED');
 if(typeof h['content-type']!=='string'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']))return fail(res,415,'COUNSELOR_CONTENT_TYPE_DENIED');
 if(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>32768))return fail(res,413,'COUNSELOR_PAYLOAD_DENIED');
 const v=payload(req,t);if(!v)return fail(res,422,'COUNSELOR_INPUT_DENIED');
 const digest=counselorWriteDigest(req);if(!digest)return fail(res,401,'COUNSELOR_SESSION_DENIED');
 const given=h['x-jg-counselor-csrf'];
 if(typeof given!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(given)||!crypto.timingSafeEqual(Buffer.from(given),Buffer.from(counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET))))return fail(res,403,'COUNSELOR_CSRF_DENIED');
 try{
  const ok=await limiter(req,res,{scope:'m140-counselor-write',limit:25,windowSeconds:60,failClosed:true});
  if(ok!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){if(res.headersSent||res.writableEnded)return;return fail(res,503,'COUNSELOR_RATE_UNAVAILABLE');}
  const r=await rest('rpc/m140_guarded_counselor_write',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_session_digest:digest,p_action:t.action,p_payload:v,p_request_id:'m140-'+crypto.randomUUID()}),timeoutMs:10000});
  const b=await r.json();
  if(r.status===409&&b?.code==='23505')return fail(res,409,'COUNSELOR_AUDIT_CONFLICT');
  if(r.status!==200||r.ok!==true)return fail(res,503,'COUNSELOR_DB_UNAVAILABLE');
  if(b?.success===false){
   const status={COUNSELOR_WRITES_BLOCKED:503,COUNSELOR_SCOPE_DENIED:403,INVALID_INPUT:422,VERSION_CONFLICT:409,REPORT_ALREADY_EXISTS:409,REPORT_LOCKED:409,REQUIRED_NOTES_MISSING:422};
   return fail(res,status[b.code]||503,status[b.code]?b.code:'COUNSELOR_DB_UNAVAILABLE');
  }
  const report=b?.success===true&&canonical(b.data,t,v);
  if(!report||!Number.isSafeInteger(b.gateRevision)||b.gateRevision<1)return fail(res,503,'COUNSELOR_DB_UNAVAILABLE');
  return res.status(t.action==='create'?201:200).json({success:true,report});
 }catch{return fail(res,503,'COUNSELOR_DB_UNAVAILABLE');}
}
