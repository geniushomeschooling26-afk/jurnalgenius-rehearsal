// M-142B default-OFF individual staff administration.
import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken} from './staffIndividualSession.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
const PATH='/api/admin/counselor-administration',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,MONTH=/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/,LOGIN=/^[a-z0-9][a-z0-9._-]{2,63}$/,CSRF=/^[A-Za-z0-9_-]{43}$/;
const scrypt=promisify(crypto.scrypt),uuid=v=>typeof v==='string'&&UUID.test(v),rev=v=>Number.isSafeInteger(v)&&v>=-1&&v<2147483647;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const fail=(res,status,code)=>res.status(status).json({success:false,error:{code},message:'Administrasi konselor belum dapat diproses.'});
function config(e){
 if(e.JG_COUNSELOR_ADMIN_MODE!=='preview'||e.JG_STAFF_OIDC_MODE!=='preview'||e.VERCEL_ENV!=='preview'||e.SUPABASE_URL!=='https://jbalmcdlclnipljkurpe.supabase.co'||!/^sb_secret_.{20,}$/.test(e.SUPABASE_SECRET_KEY||'')||typeof e.JG_COUNSELOR_ADMIN_CSRF_SECRET!=='string'||e.JG_COUNSELOR_ADMIN_CSRF_SECRET.length<32||e.JG_COUNSELOR_ADMIN_ORIGIN!==e.JG_STAFF_OIDC_APP_ORIGIN)return null;
 try{const u=new URL(e.JG_COUNSELOR_ADMIN_ORIGIN);return u.protocol==='https:'&&u.origin===e.JG_COUNSELOR_ADMIN_ORIGIN?u:null;}catch{return null;}
}
function parse(b){
 if(!b||typeof b!=='object'||Array.isArray(b))return null;const a=b.action;
 if(a==='teachers'||a==='students'){if(!exact(b,a==='teachers'?'action,cursor':'action,cursor,teacherId')||(b.cursor!==null&&!uuid(b.cursor))||(a==='students'&&!uuid(b.teacherId)))return null;return {navigation:true,action:a,teacher:b.teacherId??null,cursor:b.cursor};}
 const keys={read_account:'action,teacherId',read_grant:'action,month,studentId,teacherId',provision:'action,expectedRevision,login,password,teacherId',reset:'action,expectedRevision,password,teacherId',status:'action,enabled,expectedRevision,teacherId',grant:'action,enabled,expectedRevision,month,studentId,teacherId'};
 if(typeof a!=='string'||!Object.hasOwn(keys,a)||!exact(b,keys[a])||!uuid(b.teacherId))return null;
 if((a==='grant'||a==='read_grant')&&(!uuid(b.studentId)||typeof b.month!=='string'||!MONTH.test(b.month)))return null;
 if((a==='provision'||a==='reset')&&(typeof b.password!=='string'||b.password.length<12||b.password.length>200))return null;
 if(a==='provision'&&(typeof b.login!=='string'||!LOGIN.test(b.login)||b.expectedRevision!==-1))return null;
 if((a==='status'||a==='grant')&&typeof b.enabled!=='boolean')return null;
 if(!a.startsWith('read_')&&!rev(b.expectedRevision))return null;
 return {action:a,teacher:b.teacherId,student:b.studentId??null,month:b.month??null,login:b.login??null,password:b.password??null,enabled:b.enabled??null,expected:b.expectedRevision??null};
}
async function hash(password){const salt=crypto.randomBytes(16),key=await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return 'scrypt-v1:16384:8:1:'+salt.toString('base64url')+':'+key.toString('base64url');}
function valid(data,v){
 if(v.navigation){if(!exact(data,'nextCursor,rows,success')||!Array.isArray(data.rows)||data.rows.length>50)return false;let last=v.cursor||'';for(const r of data.rows){if(!exact(r,'active,id,name')||!uuid(r.id)||r.id<=last||typeof r.name!=='string'||r.name.length>500||typeof r.active!=='boolean')return false;last=r.id;}return data.nextCursor===null||(data.rows.length===50&&data.nextCursor===last);}
 if(data.teacherId!==v.teacher||!rev(data.revision))return false;
 if(v.action==='read_account')return exact(data,'enabled,login,revision,success,teacherId')&&(data.revision===-1?data.login===null&&data.enabled===null:typeof data.login==='string'&&LOGIN.test(data.login)&&typeof data.enabled==='boolean');
 if(v.action==='read_grant')return exact(data,'enabled,month,revision,studentId,success,teacherId')&&data.studentId===v.student&&data.month===v.month&&(data.revision===-1?data.enabled===null:typeof data.enabled==='boolean');
 return exact(data,'enabled,revision,success,teacherId')&&data.revision===v.expected+1&&typeof data.enabled==='boolean'&&(v.action==='provision'?data.enabled===false:v.enabled===null||data.enabled===v.enabled);
}
export async function executeCounselorAdminM142(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const origin=config(env);if(!origin)return fail(res,503,'COUNSELOR_ADMIN_BLOCKED');
 const h=req.headers||{},bootstrap=req.method==='GET'&&req.url===PATH+'/bootstrap',post=req.method==='POST'&&req.url===PATH;
 if((!bootstrap&&!post)||Object.keys(req.query||{}).length||h.host!==origin.host||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'||h['x-jg-counselor-admin-mode']!=='preview'||(h.origin!==undefined&&h.origin!==origin.origin)||(post&&h.origin!==origin.origin))return fail(res,403,'COUNSELOR_ADMIN_REQUEST_DENIED');
 if(bootstrap&&(req.body!=null||h['content-type']!==undefined||(h['content-length']!==undefined&&String(h['content-length'])!=='0')))return fail(res,422,'COUNSELOR_ADMIN_INPUT_DENIED');
 if(post&&(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||'')||(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>4096))))return fail(res,422,'COUNSELOR_ADMIN_INPUT_DENIED');
 const digest=staffSessionDigestFromRequest(req);if(!digest)return fail(res,401,'COUNSELOR_ADMIN_SESSION_DENIED');
 const csrf=()=>makeStaffSessionCsrfToken(req,{secret:'m142:'+env.JG_COUNSELOR_ADMIN_CSRF_SECRET});let v;
 if(post){const given=h['x-jg-counselor-admin-csrf'];if(typeof given!=='string'||!CSRF.test(given)||!crypto.timingSafeEqual(Buffer.from(given),Buffer.from(csrf())))return fail(res,403,'COUNSELOR_ADMIN_CSRF_DENIED');v=parse(req.body);if(!v)return fail(res,422,'COUNSELOR_ADMIN_INPUT_DENIED');}
 try{
  const allowed=await limiter(req,res,{scope:'m142-counselor-admin-'+(bootstrap?'bootstrap':v.password?'credential':'operation'),limit:bootstrap?60:v.password?8:30,windowSeconds:60,failClosed:true});
  if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1')return res.headersSent||res.writableEnded?undefined:fail(res,503,'COUNSELOR_ADMIN_RATE_UNAVAILABLE');
  let name,p;
  if(bootstrap||v.navigation){name='m142_admin_navigation';p={p_digest:digest,p_action:bootstrap?'bootstrap':v.action,p_teacher:bootstrap?null:v.teacher,p_cursor:bootstrap?null:v.cursor};}
  else{name='m142_admin';p={p_digest:digest,p_action:v.action,p_teacher:v.teacher,p_student:v.student,p_month:v.month?v.month+'-01':null,p_login:v.login,p_hash:v.password===null?null:await hash(v.password),p_enabled:v.enabled,p_expected:v.expected,p_request:v.action.startsWith('read_')?null:'m142-'+crypto.randomUUID()};}
  const r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),timeoutMs:10000});
  if(r?.status===409)return fail(res,409,'COUNSELOR_ADMIN_CONFLICT');if(r?.status!==200||r.ok!==true)return fail(res,503,'COUNSELOR_ADMIN_UNAVAILABLE');
  const d=await r.json();if(d?.success===false){const status={ADMIN_SCOPE_DENIED:403,ADMIN_BLOCKED:503,INVALID_INPUT:422,STALE_REVISION:409}[d.code];return fail(res,status||503,status?d.code:'COUNSELOR_ADMIN_UNAVAILABLE');}
  if(d?.success!==true)return fail(res,503,'COUNSELOR_ADMIN_INVALID_REPLY');
  if(bootstrap){if(!exact(d,'role,success')||d.role!=='academic_admin')return fail(res,503,'COUNSELOR_ADMIN_INVALID_REPLY');return res.status(200).json({success:true,csrfToken:csrf()});}
  if(!valid(d,v))return fail(res,503,'COUNSELOR_ADMIN_INVALID_REPLY');return res.status(200).json(d);
 }catch{return res.headersSent||res.writableEnded?undefined:fail(res,503,'COUNSELOR_ADMIN_UNAVAILABLE');}
}
