// M-141 independent counselor credentials. No academic role or legacy cookie.
import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
import {COUNSELOR_WRITE_COOKIE,counselorWriteDigest,counselorWriteCsrf} from './counselorWriterM140.js';
const scrypt=promisify(crypto.scrypt);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MONTH=/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;
const HASH=/^scrypt-v1:16384:8:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$/;
const DUMMY='scrypt-v1:16384:8:1:'+Buffer.alloc(16).toString('base64url')+':'+Buffer.alloc(64).toString('base64url');
const cookie=(value,age)=>`${COUNSELOR_WRITE_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
export function counselorLifecycleReady(env){
 if(env.JG_COUNSELOR_SESSION_MODE!=='preview'||env.JG_COUNSELOR_WRITE_MODE!=='preview'||env.VERCEL_ENV!=='preview'
  ||env.SUPABASE_URL!=='https://jbalmcdlclnipljkurpe.supabase.co'||!/^sb_secret_.{20,}$/.test(env.SUPABASE_SECRET_KEY||'')
  ||typeof env.JG_COUNSELOR_WRITE_CSRF_SECRET!=='string'||env.JG_COUNSELOR_WRITE_CSRF_SECRET.length<32)return false;
 try{const u=new URL(env.JG_COUNSELOR_WRITE_ORIGIN);return u.protocol==='https:'&&u.origin===env.JG_COUNSELOR_WRITE_ORIGIN;}catch{return false;}
}
const fail=(res,status,code)=>res.status(status).json({success:false,error:{code},message:'Akses konselor belum dapat diproses.'});
async function verify(password,hash){
 const valid=typeof hash==='string'&&HASH.test(hash),parts=(valid?hash:DUMMY).split(':');
 const derived=await scrypt(password,Buffer.from(parts[4],'base64url'),64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
 return crypto.timingSafeEqual(derived,Buffer.from(parts[5],'base64url'))&&valid;
}
function validRows(b,month,student,cursor){
 if(!b||Object.keys(b).sort().join(',')!=='nextCursor,rows'||!Array.isArray(b.rows)||b.rows.length>50
  ||(b.nextCursor!==null&&!UUID.test(b.nextCursor))||(student&&b.rows.length!==1))return false;
 let last=cursor||'';
 for(const row of b.rows){
  if(!row||Object.keys(row).sort().join(',')!=='month,name,report,studentId'||!UUID.test(row.studentId)||row.studentId<=last
   ||row.month!==month||typeof row.name!=='string'||row.name.length>500||(student&&row.studentId!==student))return false;
  last=row.studentId;
  const r=row.report;
  if(r!==null&&(!r||Object.keys(r).sort().join(',')!=='behaviorDescription,followUpPlan,id,month,revisionNote,status,studentId,updatedAt,version'
   ||!UUID.test(r.id)||r.studentId!==row.studentId||r.month!==month||!['draft','revision_requested','submitted','verified'].includes(r.status)
   ||!Number.isSafeInteger(r.version)||r.version<1||r.version>=2147483647
   ||typeof r.behaviorDescription!=='string'||r.behaviorDescription.length>4000||typeof r.followUpPlan!=='string'||r.followUpPlan.length>4000
   ||typeof r.revisionNote!=='string'||r.revisionNote.length>2000||typeof r.updatedAt!=='string'||!Number.isFinite(Date.parse(r.updatedAt))))return false;
 }
 return b.nextCursor===null||b.nextCursor>=(last||cursor||'');
}
export async function executeCounselorLifecycleM141(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');res.setHeader('X-Content-Type-Options','nosniff');
 if(!counselorLifecycleReady(env))return fail(res,503,'COUNSELOR_SESSION_BLOCKED');
 const h=req.headers||{};
 const action=({'POST /api/counselor/login':'login','GET /api/counselor/bootstrap':'bootstrap','POST /api/counselor/logout':'logout','POST /api/counselor/scoped-read':'read'})[req.method+' '+req.url];
 if(!action||Object.keys(req.query||{}).length)return fail(res,403,'COUNSELOR_ROUTE_DENIED');
 if(h.host!==new URL(env.JG_COUNSELOR_WRITE_ORIGIN).host||(h.origin!==undefined&&h.origin!==env.JG_COUNSELOR_WRITE_ORIGIN)
  ||(req.method==='POST'&&h.origin!==env.JG_COUNSELOR_WRITE_ORIGIN)||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'
  ||h['x-jg-counselor-mode']!=='preview')return fail(res,403,'COUNSELOR_ORIGIN_DENIED');
 if(req.method==='POST'&&(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||'')
  ||!req.body||typeof req.body!=='object'||Array.isArray(req.body)))return fail(res,422,'COUNSELOR_INPUT_DENIED');
 if(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>4096))return fail(res,413,'COUNSELOR_INPUT_DENIED');
 if(action==='bootstrap'&&(req.body!=null||h['content-type']!==undefined))return fail(res,422,'COUNSELOR_INPUT_DENIED');
 const body=req.body||{};let month=null,student=null,cursor=null;
 if(action==='login'&&(Object.keys(body).sort().join(',')!=='login,password'||typeof body.login!=='string'||!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(body.login)
  ||typeof body.password!=='string'||body.password.length<1||body.password.length>200))return fail(res,422,'COUNSELOR_INPUT_DENIED');
 if(action==='logout'&&Object.keys(body).length)return fail(res,422,'COUNSELOR_INPUT_DENIED');
 if(action==='read'){
  if(Object.keys(body).sort().join(',')!=='cursor,month,studentId'||!MONTH.test(body.month)||typeof body.month!=='string'
   ||(body.studentId!==null&&(typeof body.studentId!=='string'||!UUID.test(body.studentId)))
   ||(body.cursor!==null&&(typeof body.cursor!=='string'||!UUID.test(body.cursor)))||(body.studentId&&body.cursor))return fail(res,422,'COUNSELOR_INPUT_DENIED');
  ({month,studentId:student,cursor}=body);
 }
 const digest=counselorWriteDigest(req);
 if(action!=='login'&&!digest)return fail(res,401,'COUNSELOR_SESSION_DENIED');
 if(action==='logout'||action==='read'){
  const given=h['x-jg-counselor-csrf'];
  if(typeof given!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(given)||!crypto.timingSafeEqual(Buffer.from(given),Buffer.from(counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET))))return fail(res,403,'COUNSELOR_CSRF_DENIED');
 }
 async function rpc(name,payload){
  const r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),timeoutMs:10000});
  if(r?.status!==200||r.ok!==true)throw Error('RPC_UNAVAILABLE');return r.json();
 }
 try{
  const ok=await limiter(req,res,{scope:'m141-counselor-'+action,limit:action==='login'?6:60,windowSeconds:action==='login'?900:60,failClosed:true});
  if(ok!==true||res.getHeader?.('X-RateLimit-Degraded')==='1')return res.headersSent||res.writableEnded?undefined:fail(res,503,'COUNSELOR_RATE_UNAVAILABLE');
  if(action==='login'){
   const a=await rpc('m141_session',{p_action:'lookup',p_login:body.login,p_hash:null,p_digest:null});
   const hash=a&&Object.keys(a).join(',')==='passwordHash'?a.passwordHash:null;
   if(!await verify(body.password,hash))return fail(res,401,'COUNSELOR_CREDENTIALS_INVALID');
   const token=crypto.randomBytes(32).toString('base64url'),newDigest=crypto.createHash('sha256').update('jurnalgenius:counselor-write:v1:'+token).digest('hex');
   const issued=await rpc('m141_session',{p_action:'issue',p_login:body.login,p_hash:hash,p_digest:newDigest});
   if(!issued||Object.keys(issued).sort().join(',')!=='expiresAt,issued'||issued.issued!==true||!Number.isFinite(Date.parse(issued.expiresAt)))return fail(res,401,'COUNSELOR_CREDENTIALS_INVALID');
   // Rotate an existing browser session before replacing its cookie.
   if(digest){const old=await rpc('m141_session',{p_action:'revoke',p_login:null,p_hash:null,p_digest:digest});if(old?.revoked!==true)throw Error('REVOKE_FAILED');}
   res.setHeader('Set-Cookie',cookie(token,14400));return res.status(200).json({success:true,authenticated:true});
  }
  if(action==='logout'){
   const result=await rpc('m141_session',{p_action:'revoke',p_login:null,p_hash:null,p_digest:digest});
   if(result?.revoked!==true||Object.keys(result).join(',')!=='revoked')throw Error('REVOKE_FAILED');
   res.setHeader('Set-Cookie',cookie('',0));return res.status(200).json({success:true,authenticated:false});
  }
  const data=await rpc('m141_read',{p_digest:digest,p_action:action==='bootstrap'?'bootstrap':student?'detail':'list',p_month:month?month+'-01':null,p_student:student,p_cursor:cursor});
  if(data===null)return fail(res,401,'COUNSELOR_SESSION_OR_SCOPE_DENIED');
  if(action==='bootstrap'){
   if(data.authenticated!==true||Object.keys(data).join(',')!=='authenticated')throw Error('INVALID_DTO');
   return res.status(200).json({success:true,csrfToken:counselorWriteCsrf(req,env.JG_COUNSELOR_WRITE_CSRF_SECRET)});
  }
  if(!validRows(data,month,student,cursor))throw Error('INVALID_DTO');
  return res.status(200).json({success:true,...data});
 }catch{
  if(action==='logout')res.setHeader('Set-Cookie',cookie('',0));
  return fail(res,503,'COUNSELOR_SERVICE_UNAVAILABLE');
 }
}
