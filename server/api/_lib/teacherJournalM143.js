// M-143D2B teacher journal transport, default OFF. No staff/counselor/legacy fallback.
import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
import {validateJournalPayload} from './journalValidation.js';
import {buildTeacherJournalCsv,teacherJournalCsvFilename} from './teacherJournalCsvM143.js';
export const TEACHER_COOKIE='__Host-jg_teacher_journal';
const PATH='/api/teacher/journal',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,MONTH=/^(?:19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/,HASH=/^scrypt-v1:16384:8:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$/,TOKEN=/^[A-Za-z0-9_-]{43}$/;
const scrypt=promisify(crypto.scrypt),DUMMY='scrypt-v1:16384:8:1:'+Buffer.alloc(16).toString('base64url')+':'+Buffer.alloc(64).toString('base64url');
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),exact=(v,k)=>obj(v)&&Object.keys(v).sort().join(',')===k,uuid=v=>typeof v==='string'&&UUID.test(v),month=v=>typeof v==='string'&&MONTH.test(v);
const cookie=(v,age)=>TEACHER_COOKIE+'='+v+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const digest=v=>crypto.createHash('sha256').update('jurnalgenius:teacher-journal:v1:'+v).digest('hex');
export function teacherJournalDigest(req){const h=req.headers?.cookie;if(typeof h!=='string')return null;const a=h.split(';').map(s=>s.trim()).filter(s=>s.startsWith(TEACHER_COOKIE+'='));if(a.length!==1)return null;const t=a[0].slice(TEACHER_COOKIE.length+1);return TOKEN.test(t)?digest(t):null;}
export function teacherJournalCsrf(d,secret){return crypto.createHmac('sha256',secret).update('m143:teacher-journal:csrf:'+d).digest('base64url');}
const fail=(res,status,code)=>res.status(status).json({success:false,error:{code},message:'Jurnal guru belum dapat diproses.'});
export function teacherCleanRequested(env=process.env){return Boolean(env.JG_TEACHER_JOURNAL_MODE||env.JG_STAFF_DB_CONTRACT);}
export function blockLegacyTeacherJournal(req,res,env=process.env){if(!teacherCleanRequested(env))return false;res.setHeader('Cache-Control','no-store, private');fail(res,503,'LEGACY_JOURNAL_ROUTE_BLOCKED');return true;}
function config(e){
 if(e.JG_TEACHER_JOURNAL_MODE!=='preview'||e.JG_STAFF_DB_CONTRACT!=='clean-m143'||e.VERCEL_ENV!=='preview'||e.SUPABASE_URL!=='https://jbalmcdlclnipljkurpe.supabase.co'||!/^sb_secret_.{20,}$/.test(e.SUPABASE_SECRET_KEY||'')||typeof e.JG_TEACHER_JOURNAL_CSRF_SECRET!=='string'||e.JG_TEACHER_JOURNAL_CSRF_SECRET.length<32)return null;
 try{const u=new URL(e.JG_TEACHER_JOURNAL_ORIGIN);return u.protocol==='https:'&&u.origin===e.JG_TEACHER_JOURNAL_ORIGIN?u:null;}catch{return null;}
}
async function verify(password,hash){const valid=typeof hash==='string'&&HASH.test(hash),parts=(valid?hash:DUMMY).split(':');const expected=Buffer.from(parts[5],'base64url'),key=await scrypt(password,Buffer.from(parts[4],'base64url'),64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return expected.length===64&&crypto.timingSafeEqual(key,expected)&&valid;}
function parse(b){
 if(!obj(b)||typeof b.action!=='string')return null;
 if(b.action==='login')return exact(b,'action,login,password')&&typeof b.login==='string'&&/^[a-z0-9][a-z0-9._-]{2,63}$/.test(b.login)&&typeof b.password==='string'&&b.password.length>=1&&b.password.length<=200?b:null;
 if(b.action==='logout')return exact(b,'action')?b:null;
 if(['subjects','roster','history'].includes(b.action)){
  if(!exact(b,b.action==='roster'?'action,cursor,month,subjectId':'action,cursor,month')||!month(b.month)||(b.cursor!==null&&!uuid(b.cursor))||(b.action==='roster'&&!uuid(b.subjectId)))return null;return b;
 }
 if(b.action==='export')return exact(b,'action,expectedRevision,format,journalId')&&uuid(b.journalId)&&b.format==='csv'&&Number.isSafeInteger(b.expectedRevision)&&b.expectedRevision>=0&&b.expectedRevision<=2147483647?b:null;
 if(b.action==='detail'||b.action==='deliveryStatus')return exact(b,'action,journalId')&&uuid(b.journalId)?b:null;
 if(!['create','replace'].includes(b.action)||!exact(b,'action,expectedRevision,payload,subjectId')||!uuid(b.subjectId)||!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||b.expectedRevision>=2147483647||(b.action==='create'&&b.expectedRevision!==0))return null;
 const p=b.payload;if(!exact(p,b.action==='create'?'materiPelajaran,sessionKey,siswa,tanggal':'materiPelajaran,originalSessionKey,sessionKey,siswa,tanggal')||!Array.isArray(p.siswa)||!['sessionKey','tanggal','materiPelajaran'].every(k=>typeof p[k]==='string')||(b.action==='replace'&&typeof p.originalSessionKey!=='string'))return null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(p.tanggal)||!Number.isFinite(Date.parse(p.tanggal+'T00:00:00Z'))||new Date(p.tanggal+'T00:00:00Z').toISOString().slice(0,10)!==p.tanggal||p.sessionKey.length>140||(p.originalSessionKey?.length||0)>140)return null;
 for(const s of p.siswa){if(!exact(s,'catatanAkademis,catatanSikap,id,kategori,keterangan,nama,status,nilai'.split(',').sort().join(','))||!['catatanAkademis','catatanSikap','id','kategori','keterangan','nama','status'].every(k=>typeof s[k]==='string')||(s.nilai!==null&&typeof s.nilai!=='number'))return null;}
 const checked=validateJournalPayload({...p,kakakPengajar:'session-derived',mataPelajaran:'subject-derived',operation:b.action==='create'?'create':'update'});
 if(!checked.ok)return null;
 const {kakakPengajar,mataPelajaran,...payload}=checked.value;
 if(Buffer.byteLength(JSON.stringify(payload))>30000)return null;
 return {...b,payload};
}
const text=(v,max=4000)=>typeof v==='string'&&v.length<=max;
function validJournal(j,detail=false){
 if(!exact(j,detail?'date,id,material,revision,sessionKey,students,subjectId':'date,id,material,revision,sessionKey,subjectId')||!uuid(j.id)||!uuid(j.subjectId)||!text(j.sessionKey,140)||!text(j.material,4000)||!text(j.date,10)||!/^\d{4}-\d{2}-\d{2}$/.test(j.date)||!Number.isSafeInteger(j.revision)||j.revision<0)return false;
 if(!detail)return true;
 return Array.isArray(j.students)&&j.students.length>=1&&j.students.length<=100&&j.students.every(s=>exact(s,'catatanAkademis,catatanSikap,id,kategori,kelas,keterangan,nama,nilai,status')&&['catatanAkademis','catatanSikap','id','kategori','kelas','keterangan','nama'].every(k=>text(s[k]))&&['Hadir','Sakit','Izin','Alpa'].includes(s.status)&&(s.nilai===null||(Number.isFinite(s.nilai)&&s.nilai>=0&&s.nilai<=100)));
}
function validRead(d,b){
 if(b.action==='detail')return exact(d,'journal,success')&&d.success===true&&validJournal(d.journal,true)&&d.journal.id===b.journalId;
 if(!exact(d,'nextCursor,rows,success')||d.success!==true||!Array.isArray(d.rows)||d.rows.length>50)return false;
 let last=b.cursor||'';for(const r of d.rows){
  if(!obj(r)||!uuid(r.id)||r.id<=last)return false;last=r.id;
  if(b.action==='subjects'){if(!exact(r,'id,name')||!text(r.name,500))return false;}
  else if(b.action==='roster'){if(!exact(r,'active,category,code,id,level,name')||!['category','code','level','name'].every(k=>text(r[k],500))||typeof r.active!=='boolean')return false;}
  else if(!validJournal(r)||r.date.slice(0,7)!==b.month)return false;
 }
 return d.nextCursor===null||(d.rows.length===50&&d.nextCursor===last);
}
export async function executeTeacherJournalM143(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Pragma','no-cache');res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const origin=config(env);if(!origin)return fail(res,503,'TEACHER_JOURNAL_BLOCKED');
 const h=req.headers||{},boot=req.method==='GET'&&req.url===PATH+'/bootstrap',post=req.method==='POST'&&req.url===PATH;
 if((!boot&&!post)||Object.keys(req.query||{}).length||h.host!==origin.host||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'||h['x-jg-teacher-mode']!=='preview'||(h.origin!==undefined&&h.origin!==origin.origin)||(post&&h.origin!==origin.origin))return fail(res,403,'TEACHER_ROUTE_DENIED');
 if(boot&&(req.body!=null||h['content-type']!==undefined||(h['content-length']!==undefined&&String(h['content-length'])!=='0')))return fail(res,422,'INVALID_INPUT');
 let b;
 if(post){try{if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||'')||(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>32768))||!obj(req.body)||Buffer.byteLength(JSON.stringify(req.body))>32768||!(b=parse(req.body)))return fail(res,422,'INVALID_INPUT');}catch{return fail(res,422,'INVALID_INPUT');}}
 const action=boot?'bootstrap':b.action,d=teacherJournalDigest(req);
 if(action!=='login'&&!d)return fail(res,401,'TEACHER_SESSION_DENIED');
 const csrf=()=>teacherJournalCsrf(d,env.JG_TEACHER_JOURNAL_CSRF_SECRET);
 if(post&&action!=='login'){const given=h['x-jg-teacher-csrf'];if(typeof given!=='string'||!TOKEN.test(given)||!crypto.timingSafeEqual(Buffer.from(given),Buffer.from(csrf())))return fail(res,403,'TEACHER_CSRF_DENIED');}
 async function rpc(n,p){const r=await rest('rpc/'+n,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),timeoutMs:15000});if(r?.status===409)return {success:false,code:'AUDIT_CONFLICT'};if(r?.status!==200||r.ok!==true)throw Error('RPC_UNAVAILABLE');return r.json();}
 try{
  const ok=await limiter(req,res,{scope:'m143-teacher-'+action,limit:action==='login'?6:action==='export'?20:['create','replace'].includes(action)?25:60,windowSeconds:action==='login'?900:60,failClosed:true});if(ok!==true||res.getHeader?.('X-RateLimit-Degraded')==='1')return res.headersSent||res.writableEnded?undefined:fail(res,503,'TEACHER_RATE_UNAVAILABLE');
  if(action==='login'){
   const a=await rpc('m143_teacher_session',{p_action:'lookup',p_login:b.login,p_hash:null,p_digest:null});const hash=exact(a,'passwordHash')?a.passwordHash:null;
   if(!await verify(b.password,hash))return fail(res,401,'TEACHER_CREDENTIALS_INVALID');
   const token=crypto.randomBytes(32).toString('base64url');const fresh=digest(token);
   const issued=await rpc('m143_teacher_session',{p_action:'issue',p_login:b.login,p_hash:hash,p_digest:fresh});
   if(!exact(issued,'expiresAt,issued')||issued.issued!==true||!Number.isFinite(Date.parse(issued.expiresAt)))return fail(res,401,'TEACHER_CREDENTIALS_INVALID');
   if(d){const old=await rpc('m143_teacher_session',{p_action:'revoke',p_login:null,p_hash:null,p_digest:d});if(!exact(old,'revoked')||old.revoked!==true)throw Error('REVOKE_FAILED');}
   res.setHeader('Set-Cookie',cookie(token,14400));return res.status(200).json({success:true,authenticated:true});
  }
  if(action==='logout'){
   const x=await rpc('m143_teacher_session',{p_action:'revoke',p_login:null,p_hash:null,p_digest:d});if(!exact(x,'revoked')||x.revoked!==true)throw Error('REVOKE_FAILED');
   res.setHeader('Set-Cookie',cookie('',0));return res.status(200).json({success:true,authenticated:false});
  }
  if(action==='create'||action==='replace'){
   const x=await rpc('m143_teacher_write',{p_session_digest:d,p_operation:action,p_payload:b.payload,p_expected_revision:b.expectedRevision,p_request_id:'m143t-'+crypto.randomUUID(),p_subject:b.subjectId});
   if(x?.success===false){const code=x.code||x.error?.code;const statuses={TEACHER_SCOPE_DENIED:403,VERSION_CONFLICT:409,AUDIT_CONFLICT:409,DUPLICATE_SESSION:409,STUDENT_IDENTITY_CHANGED:409,INVALID_INPUT:422,STUDENT_NOT_FOUND:422,DUPLICATE_STUDENT:422,INVALID_DATE:422,INVALID_SCORE:422,REQUIRED_NOTES_MISSING:422};return fail(res,statuses[code]||503,statuses[code]?code:'TEACHER_JOURNAL_UNAVAILABLE');}
   if(!exact(x,'affectedStudents,journalId,masterEpoch,newMonth,oldMonth,operation,revision,success,teacherId')||x.success!==true||!uuid(x.journalId)||!uuid(x.teacherId)||x.operation!==action||x.revision!==(action==='create'?0:b.expectedRevision+1)||x.newMonth!==b.payload.tanggal.slice(0,7)+'-01'||(action==='create'?x.oldMonth!==null:typeof x.oldMonth!=='string')||!Number.isSafeInteger(x.masterEpoch)||x.masterEpoch<0||!Array.isArray(x.affectedStudents)||x.affectedStudents.length<1||x.affectedStudents.length>200||x.affectedStudents.some((id,i)=>!uuid(id)||(i&&id<=x.affectedStudents[i-1])))return fail(res,503,'TEACHER_INVALID_REPLY');
   return res.status(action==='create'?201:200).json({success:true,journalId:x.journalId,revision:x.revision});
  }
  if(action==='export'){
   // Reuse the exact detail scope (owner, current assignments, session and locks).
   const x=await rpc('m143_teacher_read',{p_digest:d,p_action:'detail',p_month:null,p_subject:null,p_journal:b.journalId,p_cursor:null});
   if(x===null)return fail(res,403,'TEACHER_SCOPE_DENIED');
   if(!validRead(x,{action:'detail',journalId:b.journalId}))throw Error('INVALID_DTO');
   if(x.journal.revision!==b.expectedRevision)return fail(res,409,'VERSION_CONFLICT');
   const csv=buildTeacherJournalCsv(x.journal);
   if(Buffer.byteLength(csv)>6*1024*1024)throw Error('EXPORT_TOO_LARGE');
   res.setHeader('Content-Type','text/csv; charset=utf-8');
   res.setHeader('Content-Disposition','attachment; filename="'+teacherJournalCsvFilename(x.journal.id,x.journal.revision)+'"');
   return res.status(200).send(csv);
  }
  if(action==='deliveryStatus'){
   const x=await rpc('m143_teacher_delivery_status',{p_digest:d,p_journal:b.journalId});
   if(x===null)return fail(res,403,'TEACHER_SCOPE_DENIED');
   if(!exact(x,'journalId,latestAcknowledgedRevision,sourceRevision,state,success')||x.success!==true||x.journalId!==b.journalId||!Number.isSafeInteger(x.sourceRevision)||x.sourceRevision<0||!['missing','pending','retry','leased','lease_expired','acknowledged'].includes(x.state))throw Error('INVALID_DTO');
   const ack=x.latestAcknowledgedRevision;
   if(ack!==null&&(!Number.isSafeInteger(ack)||ack<0||ack>x.sourceRevision))throw Error('INVALID_DTO');
   if((x.state==='acknowledged')!==(ack===x.sourceRevision))throw Error('INVALID_DTO');
   return res.status(200).json(x);
  }
  const x=await rpc('m143_teacher_read',{p_digest:d,p_action:action,p_month:b?.month?b.month+'-01':null,p_subject:b?.subjectId??null,p_journal:b?.journalId??null,p_cursor:b?.cursor??null});
  if(x===null)return fail(res,403,'TEACHER_SCOPE_DENIED');
  if(boot){if(!exact(x,'success,teacher')||x.success!==true||!exact(x.teacher,'id,name')||!uuid(x.teacher.id)||!text(x.teacher.name,500))throw Error('INVALID_DTO');return res.status(200).json({success:true,teacher:x.teacher,csrfToken:csrf()});}
  if(!validRead(x,b))throw Error('INVALID_DTO');return res.status(200).json(x);
 }catch{if(action==='logout')res.setHeader('Set-Cookie',cookie('',0));return res.headersSent||res.writableEnded?undefined:fail(res,503,'TEACHER_JOURNAL_UNAVAILABLE');}
}
