// M-143E2 default-OFF scoped teacher administration; password generated only on server.
import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken} from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
const PATH='/api/admin/teacher-administration',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,MONTH=/^(?:19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/,LOGIN=/^[a-z0-9][a-z0-9._-]{2,63}$/,CSRF=/^[A-Za-z0-9_-]{43}$/;
const scrypt=promisify(crypto.scrypt),uuid=v=>typeof v==='string'&&UUID.test(v),rev=v=>Number.isSafeInteger(v)&&v>=-1&&v<=2147483647;
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),exact=(v,k)=>obj(v)&&Object.keys(v).sort().join(',')===k;
const fail=(res,status,code)=>res.status(status).json({success:false,error:{code},message:'Administrasi guru belum dapat diproses.'});
function config(e){
 if(e.JG_TEACHER_ADMIN_MODE!=='preview'||e.JG_STAFF_DB_CONTRACT!=='clean-m143'||e.JG_STAFF_OIDC_MODE!=='preview'||e.VERCEL_ENV!=='preview'||e.SUPABASE_URL!=='https://jbalmcdlclnipljkurpe.supabase.co'||!/^sb_secret_.{20,}$/.test(e.SUPABASE_SECRET_KEY||'')||typeof e.JG_TEACHER_ADMIN_CSRF_SECRET!=='string'||e.JG_TEACHER_ADMIN_CSRF_SECRET.length<32||e.JG_TEACHER_ADMIN_ORIGIN!==e.JG_STAFF_OIDC_APP_ORIGIN)return null;
 try{const u=new URL(e.JG_TEACHER_ADMIN_ORIGIN);return u.protocol==='https:'&&u.origin===e.JG_TEACHER_ADMIN_ORIGIN?u:null;}catch{return null;}
}
function parse(b){
 if(!obj(b)||typeof b.action!=='string')return null;const a=b.action;
 if(['teachers','subjects','students'].includes(a)){if(!exact(b,a==='teachers'?'action,cursor':'action,cursor,teacherId')||(b.cursor!==null&&!uuid(b.cursor))||(a!=='teachers'&&!uuid(b.teacherId)))return null;return {nav:true,action:a,teacher:b.teacherId??null,cursor:b.cursor};}
 const keys={read_account:'action,teacherId',read_assignment:'action,month,studentId,subjectId,teacherId',provision:'action,expectedRevision,login,teacherId',reset:'action,expectedRevision,teacherId',status:'action,enabled,expectedRevision,teacherId',assignment:'action,enabled,expectedRevision,month,studentId,subjectId,teacherId'};
 if(!Object.hasOwn(keys,a)||!exact(b,keys[a])||!uuid(b.teacherId))return null;
 if(['read_assignment','assignment'].includes(a)&&(!uuid(b.studentId)||!uuid(b.subjectId)||typeof b.month!=='string'||!MONTH.test(b.month)))return null;
 if(!a.startsWith('read_')&&(!rev(b.expectedRevision)||b.expectedRevision>=2147483647))return null;
 if(a==='provision'&&(typeof b.login!=='string'||!LOGIN.test(b.login)||b.expectedRevision!==-1))return null;
 if(['reset','status'].includes(a)&&b.expectedRevision<0)return null;
 if(['status','assignment'].includes(a)&&typeof b.enabled!=='boolean')return null;
 return {action:a,teacher:b.teacherId,student:b.studentId??null,subject:b.subjectId??null,month:b.month??null,login:b.login??null,enabled:b.enabled??null,expected:b.expectedRevision??null,credential:a==='provision'||a==='reset'};
}
async function hash(password){const salt=crypto.randomBytes(16),key=await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return 'scrypt-v1:16384:8:1:'+salt.toString('base64url')+':'+key.toString('base64url');}
function valid(d,v){
 if(v.nav){if(!exact(d,'nextCursor,rows,success')||!Array.isArray(d.rows)||d.rows.length>50)return false;let last=v.cursor||'';for(const r of d.rows){if(!exact(r,'active,id,name')||!uuid(r.id)||r.id<=last||typeof r.name!=='string'||r.name.length>500||typeof r.active!=='boolean')return false;last=r.id;}return d.nextCursor===(d.rows.length===50?last:null);}
 if(d.teacherId!==v.teacher||!rev(d.revision))return false;
 if(v.action==='read_account')return exact(d,'enabled,login,revision,success,teacherId')&&(d.revision===-1?d.login===null&&d.enabled===null:typeof d.login==='string'&&LOGIN.test(d.login)&&typeof d.enabled==='boolean');
 if(v.action==='read_assignment')return exact(d,'enabled,month,revision,studentId,subjectId,success,teacherId')&&d.studentId===v.student&&d.subjectId===v.subject&&d.month===v.month&&(d.revision===-1?d.enabled===null:typeof d.enabled==='boolean');
 return exact(d,'enabled,revision,success,teacherId')&&d.revision===v.expected+1&&d.enabled===(v.credential?false:v.enabled);
}
export async function executeTeacherAdminM143(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Pragma','no-cache');res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const origin=config(env);if(!origin)return fail(res,503,'TEACHER_ADMIN_BLOCKED');
 const h=req.headers||{},boot=req.method==='GET'&&req.url===PATH+'/bootstrap',post=req.method==='POST'&&req.url===PATH;
 if((!boot&&!post)||Object.keys(req.query||{}).length||h.host!==origin.host||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'||h['x-jg-teacher-admin-mode']!=='preview'||(h.origin!==undefined&&h.origin!==origin.origin)||(post&&h.origin!==origin.origin))return fail(res,403,'TEACHER_ADMIN_REQUEST_DENIED');
 if(boot&&(req.body!=null||h['content-type']!==undefined||(h['content-length']!==undefined&&String(h['content-length'])!=='0')))return fail(res,422,'INVALID_INPUT');
 if(post&&(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||'')||(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>4096))))return fail(res,422,'INVALID_INPUT');
 const digest=staffSessionDigestFromRequest(req);if(!digest)return fail(res,401,'TEACHER_ADMIN_SESSION_DENIED');
 const csrf=()=>makeStaffSessionCsrfToken(req,{secret:'m143:teacher-admin:'+env.JG_TEACHER_ADMIN_CSRF_SECRET});let v;
 if(post){const token=h['x-jg-teacher-admin-csrf'];if(typeof token!=='string'||!CSRF.test(token)||!crypto.timingSafeEqual(Buffer.from(token),Buffer.from(csrf())))return fail(res,403,'TEACHER_ADMIN_CSRF_DENIED');
  try{if(!obj(req.body)||Buffer.byteLength(JSON.stringify(req.body))>4096||!(v=parse(req.body)))return fail(res,422,'INVALID_INPUT');}catch{return fail(res,422,'INVALID_INPUT');}}
 let password=null;
 try{
  const allowed=await limiter(req,res,{scope:'m143-teacher-admin-'+(boot?'bootstrap':v.credential?'credential':v.action),limit:boot?60:v.credential?8:30,windowSeconds:60,failClosed:true});
  if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1')return res.headersSent||res.writableEnded?undefined:fail(res,503,'TEACHER_ADMIN_RATE_UNAVAILABLE');
  let name,p;
  if(boot||v.nav){name='m143_teacher_admin_navigation';p={p_digest:digest,p_action:boot?'bootstrap':v.action,p_teacher:boot?null:v.teacher,p_cursor:boot?null:v.cursor};}
  else{password=v.credential?crypto.randomBytes(24).toString('base64url'):null;name='m143_teacher_admin';p={p_digest:digest,p_action:v.action,p_teacher:v.teacher,p_student:v.student,p_subject:v.subject,p_month:v.month?v.month+'-01':null,p_login:v.login,p_hash:password===null?null:await hash(password),p_enabled:v.enabled,p_expected:v.expected,p_request:v.action.startsWith('read_')?null:'m143ta-'+crypto.randomUUID()};}
  const r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),timeoutMs:15000});
  if(r?.status===409)return fail(res,409,'TEACHER_ADMIN_CONFLICT');if(r?.status!==200||r.ok!==true)return fail(res,503,'TEACHER_ADMIN_UNAVAILABLE');
  const d=await r.json();if(d?.success===false){const status={TEACHER_ADMIN_SCOPE_DENIED:403,TEACHER_ADMIN_BLOCKED:503,INVALID_INPUT:422,STALE_REVISION:409}[d.code];return fail(res,status||503,status?d.code:'TEACHER_ADMIN_UNAVAILABLE');}
  if(d?.success!==true)return fail(res,503,'TEACHER_ADMIN_INVALID_REPLY');
  if(boot){if(!exact(d,'role,success')||d.role!=='academic_admin')return fail(res,503,'TEACHER_ADMIN_INVALID_REPLY');return res.status(200).json({success:true,csrfToken:csrf()});}
  if(!valid(d,v))return fail(res,503,'TEACHER_ADMIN_INVALID_REPLY');
  // Only the committed provision/reset response carries the generated secret. No read or retry can retrieve it.
  return res.status(200).json(password===null?d:{...d,generatedPassword:password});
 }catch{return res.headersSent||res.writableEnded?undefined:fail(res,503,'TEACHER_ADMIN_UNAVAILABLE');}finally{password=null;}
}
