import {cleanLegacyClosureRequested} from './legacyClosureM143.js';
// M-143D1 clean report API. Default OFF, independent staff cookie, no legacy fallback.
import crypto from 'node:crypto';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken} from './staffIndividualSession.js';
import {makeM138StaffSessionStore} from './staffSessionM138.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';
import {validateProfile,validateAttitudes,AcademicDataError} from './adminAcademicData.js';
import {snapshotDigest} from './studentReportDraftArchives.js';
import {buildDraftPdf} from './reportDraftPdf.js';
import {buildDraftXlsx} from './reportDraftXlsx.js';

const PATH='/api/admin/clean-reports',UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,MONTH=/^(?:19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/,SHA=/^[a-f0-9]{64}$/,CSRF=/^[A-Za-z0-9_-]{43}$/,TS=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const uuid=v=>typeof v==='string'&&UUID.test(v),month=v=>typeof v==='string'&&MONTH.test(v),timestamp=v=>typeof v==='string'&&TS.test(v)&&Number.isFinite(Date.parse(v)),obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),exact=(v,keys)=>obj(v)&&Object.keys(v).sort().join(',')===keys;
const fail=(r,status,code)=>r.status(status).json({success:false,error:{code},message:'Data laporan belum dapat diproses.'});
export function cleanReportsRequested(env=process.env){return cleanLegacyClosureRequested(env);}
export function blockLegacyCleanReports(req,res,env=process.env){if(!cleanReportsRequested(env))return false;res.setHeader('Cache-Control','no-store, private');fail(res,503,'LEGACY_REPORT_ROUTE_BLOCKED');return true;}
function config(e){
 if(e.JG_STAFF_REPORT_MODE!=='preview'||e.JG_STAFF_DB_CONTRACT!=='clean-m143'||e.JG_STAFF_OIDC_MODE!=='preview'||e.VERCEL_ENV!=='preview'||e.SUPABASE_URL!=='https://jbalmcdlclnipljkurpe.supabase.co'||!/^sb_secret_.{20,}$/.test(e.SUPABASE_SECRET_KEY||'')||typeof e.JG_STAFF_REPORT_CSRF_SECRET!=='string'||e.JG_STAFF_REPORT_CSRF_SECRET.length<32||e.JG_STAFF_REPORT_ORIGIN!==e.JG_STAFF_OIDC_APP_ORIGIN)return null;
 try{const u=new URL(e.JG_STAFF_REPORT_ORIGIN);return u.protocol==='https:'&&u.origin===e.JG_STAFF_REPORT_ORIGIN?u:null;}catch{return null;}
}
const PROFILE=['nis','className','birthPlace','birthDate','program','guardianName','guardianPhone','guardianAddress','registeredOn'],GRADES=['kerajinan','kesopanan','kedisiplinan','tanggungJawab','toleransi','komunikasi'];
const keys=x=>x.slice().sort().join(',');
function parse(b){
 if(!obj(b)||!uuid(b.studentId)||typeof b.action!=='string')return null;
 const action=b.action;
 if(action==='profile_read'||action==='profile_save'||action==='attitudes_read'||action==='attitudes_save'){
  const kind=action.startsWith('profile')?'profile':'attitudes',write=action.endsWith('_save');
  const fields=['action','studentId',...(kind==='attitudes'?['month']:[]),...(write?['data']:[])];
  if(!exact(b,keys(fields))||(kind==='attitudes'&&!month(b.month)))return null;
  let value=null;if(write)value=kind==='profile'?validateProfile(b.data):validateAttitudes(b.data);
  if(write&&value.expectedVersion>=2147483647)return null;
  return {action,kind,write,student:b.studentId,month:b.month??null,value};
 }
 if(action==='recap'){if(!exact(b,'action,cursor,month,studentId')||!month(b.month)||(b.cursor!==null&&(!exact(b.cursor,'gateRevision,journalId,masterEpoch')||!uuid(b.cursor.journalId)||!Number.isSafeInteger(b.cursor.gateRevision)||b.cursor.gateRevision<0||!Number.isSafeInteger(b.cursor.masterEpoch)||b.cursor.masterEpoch<0)))return null;return {action,student:b.studentId,month:b.month,cursor:b.cursor};}
 const fields={preview:['action','studentId','month'],create:['action','studentId','month'],list:['action','studentId','month','cursor'],detail:['action','studentId','month','archiveId'],export:['action','studentId','month','archiveId','format']};
 if(!Object.hasOwn(fields,action)||!exact(b,keys(fields[action]))||!month(b.month))return null;
 if((action==='detail'||action==='export')&&!uuid(b.archiveId))return null;
 if(action==='export'&&!['pdf','xlsx'].includes(b.format))return null;
 if(action==='list'&&b.cursor!==null&&(!exact(b.cursor,'createdAt,id')||!timestamp(b.cursor.createdAt)||!uuid(b.cursor.id)))return null;
 return {action,student:b.studentId,month:b.month,archive:b.archiveId??null,format:b.format??null,cursor:b.cursor??null};
}
function recordValid(r,v){
 if(!obj(r)||r.studentId!==v.student||!Number.isSafeInteger(r.version)||r.version<0||(r.updatedAt!==null&&!timestamp(r.updatedAt)))return false;
 if(v.write&&r.version!==v.value.expectedVersion+1)return false;
 if(v.kind==='profile')return exact(r,keys(['studentId','version','updatedAt',...PROFILE]))&&PROFILE.every(k=>typeof r[k]==='string');
 return exact(r,keys(['studentId','month','version','updatedAt','scaleVersion',...GRADES]))&&r.month===v.month&&typeof r.scaleVersion==='string'&&GRADES.every(k=>['','A','B','C','D'].includes(r[k]));
}
function metaValid(a,v,withSnapshot=false){
 return exact(a,keys(['id','studentId','month','status','hash','digestScheme','createdAt',...(withSnapshot?['snapshot']:[])]))
 &&uuid(a.id)&&a.studentId===v.student&&a.month===v.month&&a.status==='draft'&&typeof a.hash==='string'&&SHA.test(a.hash)&&['legacy-node-v1','pg-jsonb-v1'].includes(a.digestScheme)&&timestamp(a.createdAt)&&(!v.archive||a.id===v.archive);
}
function snapshotValid(s,v){
 if(!exact(s,keys(['reportType','finalized','issuable','student','month','profile','attitudes','counselor','activities','activityTruncated','journalEntryCount','journalEntryCounts','missing','warnings']))||s.reportType!=='internal_preview'||s.finalized!==false||s.issuable!==false||s.activityTruncated!==false||s.month!==v.month||!exact(s.student,'category,code,id,isActive,level,name')||s.student.id!==v.student||!['category','code','level','name'].every(k=>typeof s.student[k]==='string')||typeof s.student.isActive!=='boolean'||!recordValid(s.profile,{...v,kind:'profile'})||!recordValid(s.attitudes,{...v,kind:'attitudes'}))return false;
 if(s.counselor!==null&&(!exact(s.counselor,'behaviorDescription,followUpPlan,id,status,verifiedAt,version')||!uuid(s.counselor.id)||!['submitted','verified'].includes(s.counselor.status)||!Number.isSafeInteger(s.counselor.version)||s.counselor.version<1||typeof s.counselor.behaviorDescription!=='string'||typeof s.counselor.followUpPlan!=='string'||(s.counselor.verifiedAt!==null&&!timestamp(s.counselor.verifiedAt))))return false;
 if(!Array.isArray(s.activities)||s.activities.length>1000||s.journalEntryCount!==s.activities.length||!exact(s.journalEntryCounts,'Alpa,Hadir,Izin,Sakit'))return false;
 const counts={Hadir:0,Sakit:0,Izin:0,Alpa:0};
 for(const x of s.activities){if(!exact(x,'academicNote,attendance,attendanceNote,attitudeNote,date,journalId,material,score,session,subject,teacher')||!uuid(x.journalId)||typeof x.date!=='string'||!x.date.startsWith(v.month+'-')||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||x.session!==null||!Object.hasOwn(counts,x.attendance)||!['academicNote','attendanceNote','attitudeNote','material','subject','teacher'].every(k=>typeof x[k]==='string')||(x.score!==null&&(!Number.isFinite(x.score)||x.score<0||x.score>100)))return false;counts[x.attendance]++;}
 if(Object.keys(counts).some(k=>counts[k]!==s.journalEntryCounts[k]))return false;
 return ['missing','warnings'].every(k=>Array.isArray(s[k])&&s[k].length<=64&&s[k].every(x=>typeof x==='string'&&x.length<=500));
}
export function verifyCleanArchiveEnvelope(body,v){
 if(!exact(body,'archive,digestInput,success')||body.success!==true||!metaValid(body.archive,v,true)||!snapshotValid(body.archive.snapshot,v))return null;
 const a=body.archive;
 if(a.digestScheme==='legacy-node-v1'){
  if(body.digestInput!==null||snapshotDigest(a.snapshot)!==a.hash)return null;
 }else{
  const raw=body.digestInput;if(typeof raw!=='string'||Buffer.byteLength(raw)>900000)return null;
  try{if(crypto.createHash('sha256').update(raw,'utf8').digest('hex')!==a.hash||snapshotDigest(JSON.parse(raw))!==snapshotDigest(a.snapshot))return null;}catch{return null;}
 }
 return a; // digestInput NEVER sent to browser.
}
function micros(s){const n=Date.parse(s),frac=(s.match(/\.(\d{1,6})/)?.[1]||'').padEnd(6,'0');return BigInt(n)*1000n+BigInt(frac.slice(3)||0);}
function earlier(a,b){const x=micros(a.createdAt),y=micros(b.createdAt);return x<y||(x===y&&a.id<b.id);}
function listValid(d,v){
 if(!exact(d,'archives,hasMore,nextCursor,success')||!Array.isArray(d.archives)||d.archives.length>20||typeof d.hasMore!=='boolean')return false;
 let last=v.cursor;const seen=new Set();for(const a of d.archives){if(!metaValid(a,v)||seen.has(a.id)||(last&&!earlier(a,last)))return false;seen.add(a.id);last=a;}
 return d.hasMore?d.archives.length===20&&exact(d.nextCursor,'createdAt,id')&&d.nextCursor.createdAt===last.createdAt&&d.nextCursor.id===last.id:d.nextCursor===null;
}
function recapValid(d,v){
 if(!exact(d,'gateRevision,hasMore,masterEpoch,month,nextCursor,rows,studentId,success')||d.studentId!==v.student||d.month!==v.month||!Number.isSafeInteger(d.gateRevision)||d.gateRevision<0||!Number.isSafeInteger(d.masterEpoch)||d.masterEpoch<0||!Array.isArray(d.rows)||d.rows.length>50||typeof d.hasMore!=='boolean'||(v.cursor&&(d.gateRevision!==v.cursor.gateRevision||d.masterEpoch!==v.cursor.masterEpoch)))return false;
 let last=v.cursor?.journalId||'';for(const x of d.rows){if(!exact(x,'academicNote,attendance,attendanceNote,attitudeNote,date,journalId,material,revision,score,subject,teacher')||!uuid(x.journalId)||x.journalId<=last||typeof x.date!=='string'||!x.date.startsWith(v.month+'-')||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!Number.isSafeInteger(x.revision)||x.revision<0||!['Hadir','Sakit','Izin','Alpa'].includes(x.attendance)||!['academicNote','attendanceNote','attitudeNote','material','subject','teacher'].every(k=>typeof x[k]==='string')||(x.score!==null&&(!Number.isFinite(x.score)||x.score<0||x.score>100)))return false;last=x.journalId;}
 return d.hasMore?d.rows.length===50&&d.nextCursor===last:d.nextCursor===null;
}
function rpcArgs(v,digest){
 if(v.action==='recap')return ['m143_student_recap',{p_digest:digest,p_student:v.student,p_month:v.month+'-01',p_cursor:v.cursor?.journalId??null,p_gate:v.cursor?.gateRevision??null,p_epoch:v.cursor?.masterEpoch??null}];
 if(v.kind){return v.write?['m101_guarded_academic_write',{p_session_digest:digest,p_student_id:v.student,p_kind:v.kind,p_month:v.month?v.month+'-01':null,p_expected_version:v.value.expectedVersion,p_payload:v.value.data??v.value.grades,p_request_id:'m143-'+crypto.randomUUID()}]:['m143_academic_read',{p_digest:digest,p_student:v.student,p_kind:v.kind,p_month:v.month?v.month+'-01':null}];}
 return ['m143_archive_access',{p_digest:digest,p_action:v.action,p_student:v.student,p_month:v.month+'-01',p_archive:v.archive,p_format:v.format,p_cursor_at:v.cursor?.createdAt??null,p_cursor_id:v.cursor?.id??null,p_request:['create','export'].includes(v.action)?'m143-'+crypto.randomUUID():null}];
}
export async function executeCleanReports(req,res,{env=process.env,rest=supabaseRest,limiter=enforceRateLimit}={}){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Pragma','no-cache');res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const origin=config(env);if(!origin)return fail(res,503,'CLEAN_REPORTS_BLOCKED');
 const h=req.headers||{},bootstrap=req.method==='GET'&&req.url===PATH+'/bootstrap',post=req.method==='POST'&&req.url===PATH;
 if((!bootstrap&&!post)||Object.keys(req.query||{}).length||h.host!==origin.host||h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']==='navigate'||h['x-jg-report-mode']!=='preview'||(h.origin!==undefined&&h.origin!==origin.origin)||(post&&h.origin!==origin.origin))return fail(res,403,'CLEAN_REPORT_REQUEST_DENIED');
 if(bootstrap&&(req.body!=null||h['content-type']!==undefined||(h['content-length']!==undefined&&String(h['content-length'])!=='0')))return fail(res,422,'INVALID_INPUT');
 if(post&&(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||'')||(h['content-length']!==undefined&&(!/^\d+$/.test(String(h['content-length']))||Number(h['content-length'])>16384))))return fail(res,422,'INVALID_INPUT');
 const digest=staffSessionDigestFromRequest(req);if(!digest)return fail(res,401,'STAFF_SESSION_DENIED');
 const csrf=()=>makeStaffSessionCsrfToken(req,{secret:'m143:reports:'+env.JG_STAFF_REPORT_CSRF_SECRET});let v;
 if(post){
  const supplied=h['x-jg-report-csrf'];if(typeof supplied!=='string'||!CSRF.test(supplied)||!crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(csrf())))return fail(res,403,'STAFF_CSRF_DENIED');
  try{if(!obj(req.body)||Buffer.byteLength(JSON.stringify(req.body))>16384||!(v=parse(req.body)))return fail(res,422,'INVALID_INPUT');}catch(e){return fail(res,422,e instanceof AcademicDataError?e.code:'INVALID_INPUT');}
 }
 try{
  const allowed=await limiter(req,res,{scope:'m143-clean-reports-'+(bootstrap?'bootstrap':v.action),limit:bootstrap?60:v.action==='create'?8:v.action==='export'?20:v.write?25:60,windowSeconds:60,failClosed:true});
  if(allowed!==true||res.getHeader?.('X-RateLimit-Degraded')==='1')return res.headersSent||res.writableEnded?undefined:fail(res,503,'STAFF_RATE_UNAVAILABLE');
  if(bootstrap){const staff=await makeM138StaffSessionStore({rest}).resolve(digest);if(staff?.role!=='academic_admin')return fail(res,403,'STAFF_SCOPE_DENIED');return res.status(200).json({success:true,csrfToken:csrf()});}
  const [name,payload]=rpcArgs(v,digest),r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),timeoutMs:15000});
  if(r?.status===409)return fail(res,409,'AUDIT_CONFLICT');if(r?.status!==200||r.ok!==true)return fail(res,503,'CLEAN_REPORT_UNAVAILABLE');
  const d=await r.json();
  if(d?.success===false){const status={STAFF_SCOPE_DENIED:403,INVALID_INPUT:422,INVALID_GRADE:422,FIELD_TOO_LONG:422,VERSION_CONFLICT:409,STUDENT_INACTIVE_OR_MISSING:409,STUDENT_GATE_MISSING:503,ARCHIVE_BLOCKED:503,ARCHIVE_INTEGRITY_DENIED:409,TOO_MANY_ACTIVITIES:409,SNAPSHOT_TOO_LARGE:409,RECAP_CHANGED:409,RECAP_TOO_LARGE:409}[d.code];return fail(res,status||503,status?d.code:'CLEAN_REPORT_UNAVAILABLE');}
  if(d?.success!==true)return fail(res,503,'CLEAN_REPORT_INVALID_REPLY');
  if(v.kind){
   if(!recordValid(d.record,v)||!Number.isSafeInteger(d.gateRevision)||d.gateRevision<0||(v.write&&(d.version!==d.record.version||d.studentId!==v.student||d.kind!==v.kind||d.month!==(v.month?v.month+'-01':null))))return fail(res,503,'CLEAN_REPORT_INVALID_REPLY');
   return res.status(200).json({success:true,[v.kind==='profile'?'profile':'attitude']:d.record});
  }
  if(v.action==='recap'){if(!recapValid(d,v))return fail(res,503,'CLEAN_REPORT_INVALID_REPLY');return res.status(200).json({...d,nextCursor:d.hasMore?{journalId:d.nextCursor,gateRevision:d.gateRevision,masterEpoch:d.masterEpoch}:null});}
  if(v.action==='preview'){if(!exact(d,'preview,success')||!snapshotValid(d.preview,v))return fail(res,503,'CLEAN_REPORT_INVALID_REPLY');return res.status(200).json({success:true,preview:d.preview});}
  if(v.action==='list'){if(!listValid(d,v))return fail(res,503,'CLEAN_REPORT_INVALID_REPLY');return res.status(200).json(d);}
  if(v.action==='create'){if(!exact(d,'archive,outcome,success')||!metaValid(d.archive,v)||d.archive.digestScheme!=='pg-jsonb-v1'||!['created','reused'].includes(d.outcome))return fail(res,503,'CLEAN_REPORT_INVALID_REPLY');return res.status(d.outcome==='created'?201:200).json({success:true,archive:{...d.archive,reused:d.outcome==='reused'}});}
  const archive=verifyCleanArchiveEnvelope(d,v);if(!archive)return fail(res,409,'DRAFT_ARCHIVE_INTEGRITY_ERROR');
  if(v.action==='detail')return res.status(200).json({success:true,archive});
  const buffer=v.format==='pdf'?buildDraftPdf(archive.snapshot):buildDraftXlsx(archive.snapshot);if(!Buffer.isBuffer(buffer)||!buffer.length)throw Error('EMPTY_RENDER');
  res.setHeader('Content-Type',v.format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition','attachment; filename="JurnalGenius-DRAF-'+archive.month+'-'+archive.id.slice(0,8)+'.'+v.format+'"');res.setHeader('Content-Length',String(buffer.length));
  return res.status(200).send(buffer);
 }catch{return res.headersSent||res.writableEnded?undefined:fail(res,503,'CLEAN_REPORT_UNAVAILABLE');}
}
