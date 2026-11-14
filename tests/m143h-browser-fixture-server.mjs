// Synthetic-only loopback HTTPS, actual D1/D2B handlers with simulated database RPCs.
import https from 'node:https';import {readFile} from 'node:fs/promises';import {resolve,sep,extname} from 'node:path';
import {executeTeacherJournalM143} from '../server/api/_lib/teacherJournalM143.js';
import {executeCleanReports} from '../server/api/_lib/cleanReportsM143.js';
import {executePreviewStaffStudentM130Bootstrap} from '../server/api/_lib/staffStudentBootstrapM130.js';
import {executePreviewStaffStudentM129List} from '../server/api/_lib/staffStudentListM129.js';
import {bootstrapPreviewStaffLogout,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
import {env as reportEnv,snapshot,student,actor,digest,envelope,legacyId} from './m143e-clean-http-harness.mjs';
import {env as teacherEnv,teacher,subject,password,login} from './m143g-teacher-harness.mjs';
if(process.env.JG_M131_LOCAL_FIXTURE!=='synthetic-only'||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.VERCEL_ENV)throw Error('M143D3_SYNTHETIC_ONLY');
const origin='https://127.0.0.1:4177',base=resolve('dist');
const env={...reportEnv,...teacherEnv,JG_STAFF_OIDC_APP_ORIGIN:origin,JG_STAFF_REPORT_ORIGIN:origin,JG_TEACHER_JOURNAL_ORIGIN:origin,JG_STAFF_STUDENT_ORIGIN:origin,JG_STAFF_STUDENT_CSRF_SECRET:'synthetic-student-'.repeat(4),JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',JG_STAFF_STUDENT_LIST_MODE:'preview',JG_STAFF_STUDENT_READ_MODE:'preview',JG_STAFF_STUDENT_MUTATION_MODE:'preview',JG_STAFF_MASTER_CSRF_SECRET:'synthetic-master-'.repeat(4),JG_STAFF_OIDC_ISSUER:origin+'/auth/v1',JG_STAFF_OIDC_CLIENT_ID:'synthetic-client',JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:origin+'/auth/v1/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:origin+'/auth/v1/oauth/token',JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[{kty:'RSA',kid:'synthetic'}]})};
const hash=createAdminPasswordHash(password),sessions=new Set(),journalId='60000000-0000-4000-8000-000000001437';
let journal=null,profile=structuredClone(snapshot.profile),attitude=structuredClone(snapshot.attitudes),archive=null,conflict=true,staffActive=true;
const ok=x=>({success:true,...x}),no=code=>({success:false,code});
const roster={id:student,code:'M143-S',category:'SMA',level:'SMA',name:'Synthetic Student',active:true};
async function rest(path,o){
 const p=JSON.parse(o.body);let d=null;
 if(path==='rpc/m143_teacher_session'){
  if(p.p_action==='lookup'&&p.p_login===login)d={passwordHash:hash};
  if(p.p_action==='issue'&&p.p_login===login&&p.p_hash===hash){sessions.add(p.p_digest);d={issued:true,expiresAt:new Date(Date.now()+14400000).toISOString()};}
  if(p.p_action==='revoke'){sessions.delete(p.p_digest);d={revoked:true};}
 }else if(path==='rpc/m143_teacher_read'&&sessions.has(p.p_digest)){
  if(p.p_action==='bootstrap')d=ok({teacher:{id:teacher,name:'Guru Sintetis'}});
  if(p.p_action==='subjects')d=ok({rows:[{id:subject,name:'IPS'}],nextCursor:null});
  if(p.p_action==='roster'&&p.p_subject===subject)d=ok({rows:[roster],nextCursor:null});
  if(p.p_action==='history')d=ok({rows:journal&&journal.date.startsWith(p.p_month.slice(0,7))?[Object.fromEntries(Object.entries(journal).filter(([k])=>k!=='students'))]:[],nextCursor:null});
  if(p.p_action==='detail'&&journal?.id===p.p_journal)d=ok({journal});
 }else if(path==='rpc/m143_teacher_write'&&sessions.has(p.p_session_digest)&&p.p_subject===subject){
  if(p.p_operation==='replace'&&(!journal||p.p_expected_revision!==journal.revision))d=no('VERSION_CONFLICT');
  else if(p.p_operation==='create'&&journal)d=no('DUPLICATE_SESSION');
  else{const old=journal?.date.slice(0,7)+'-01',v=p.p_payload;journal={id:journalId,sessionKey:v.sessionKey,date:v.tanggal,subjectId:subject,material:v.materiPelajaran,revision:p.p_operation==='create'?0:journal.revision+1,students:v.siswa.map(s=>({id:s.id,kategori:s.kategori,nama:s.nama,kelas:'SMA',status:s.status,nilai:s.nilai,keterangan:s.keterangan,catatanAkademis:s.catatanAkademis,catatanSikap:s.catatanSikap}))};
   d=ok({journalId,teacherId:teacher,operation:p.p_operation,revision:journal.revision,affectedStudents:[student],oldMonth:p.p_operation==='create'?null:old,newMonth:journal.date.slice(0,7)+'-01',masterEpoch:1});}
 }else if(path==='rpc/m138_resolve_staff_session'&&p.p_session_digest===digest&&staffActive)d={staffId:actor,role:'academic_admin'};
 else if(path==='rpc/m138_revoke_staff_session'&&p.p_session_digest===digest){staffActive=false;d=true;}
 else if(path==='rpc/m134_student_bootstrap_for_staff'&&p.p_session_digest===digest&&staffActive)d={actorId:actor,role:'academic_admin'};
 else if(path==='rpc/m129_scoped_student_list'&&p.p_session_digest===digest&&staffActive&&!Object.hasOwn(p,'p_hold_ms'))d=ok({actorId:actor,masterEpoch:1,records:[{id:student,code:'M143-S',name:'Synthetic Student',level:'SMA',category:'SMA',isActive:true,expectedRevision:0}],hasMore:false,nextCursor:null});
 else if(path==='rpc/m143_academic_read'&&p.p_digest===digest&&p.p_student===student)d=ok({record:p.p_kind==='profile'?profile:{...attitude,month:p.p_month.slice(0,7)},gateRevision:3});
 else if(path==='rpc/m101_guarded_academic_write'&&p.p_session_digest===digest&&p.p_student_id===student){
  const isProfile=p.p_kind==='profile',record=isProfile?profile:attitude;
  if(p.p_expected_version!==record.version)d=no('VERSION_CONFLICT');
  else if(isProfile&&conflict){conflict=false;profile={...profile,version:profile.version+1};d=no('VERSION_CONFLICT');}
  else{const next={...record,...Object.fromEntries(Object.entries(p.p_payload).map(([k,v])=>[k,v??''])),version:record.version+1};if(isProfile)profile=next;else attitude={...next,month:p.p_month.slice(0,7)};d=ok({record:isProfile?profile:attitude,version:next.version,studentId:student,kind:p.p_kind,month:p.p_month,gateRevision:4});}
 }else if(path==='rpc/m143_archive_access'&&p.p_digest===digest&&p.p_student===student){
  const month=p.p_month.slice(0,7),snap={...snapshot,month,profile,attitudes:{...attitude,month}};
  if(p.p_action==='preview')d=ok({preview:snap});
  if(p.p_action==='create'){archive=envelope('pg-jsonb-v1',snap);const {snapshot:_,...meta}=archive.archive;d=ok({archive:meta,outcome:'created'});}
  if(p.p_action==='list'){const {snapshot:_,...meta}=archive?.archive||{};d=ok({archives:archive?[meta]:[],hasMore:false,nextCursor:null});}
  if(['detail','export'].includes(p.p_action)&&archive?.archive.id===p.p_archive)d=archive;
 }
 return {ok:true,status:200,json:async()=>d};
}
https.createServer({key:await readFile(process.env.JG_M131_TLS_KEY),cert:await readFile(process.env.JG_M131_TLS_CERT)},async(req,res)=>{
 try{
 if(req.headers.host!=='127.0.0.1:4177'){res.writeHead(403);return res.end();}
 res.status=n=>{res.statusCode=n;return res;};res.json=b=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(b));return res;};res.send=b=>{res.end(b);return res;};
 const u=new URL(req.url,origin);req.query=Object.fromEntries(u.searchParams);
 if(u.pathname.startsWith('/api/')){
  const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>32768){res.statusCode=413;return res.end();}parts.push(part);}if(parts.length)req.body=JSON.parse(Buffer.concat(parts).toString());
  if(u.pathname.startsWith('/api/teacher/journal'))return await executeTeacherJournalM143(req,res,{env,rest,limiter:async()=>true});
  if(u.pathname.startsWith('/api/admin/clean-reports'))return await executeCleanReports(req,res,{env,rest,limiter:async()=>true});
  if(u.pathname==='/api/admin/staff-student-bootstrap')return await executePreviewStaffStudentM130Bootstrap(req,res,{env,rest,limiter:async()=>true});
  if(u.pathname==='/api/admin/students')return await executePreviewStaffStudentM129List(req,res,{env,rest,limiter:async()=>true});
  if(u.pathname==='/api/admin/staff-oidc/logout-bootstrap')return await bootstrapPreviewStaffLogout(req,res,{env,rest,limiter:async()=>true,fixture:'m143h-logout'});
  if(u.pathname==='/api/admin/staff-oidc/logout')return await logoutPreviewStaffOidc(req,res,{env,rest,limiter:async()=>true,fixture:'m143h-logout'});
  res.statusCode=403;return res.json(no('FIXTURE_DENIED'));
 }
 const file=u.pathname.startsWith('/assets/')||u.pathname==='/genius-homeschooling-logo.png'?resolve(base,'.'+u.pathname):resolve(base,'index.html');if(!file.startsWith(base+sep))throw Error('path');const bytes=await readFile(file);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png'})[extname(file)]||'application/octet-stream');res.end(bytes);
 }catch{if(!res.headersSent){res.statusCode=503;res.end();}else res.destroy();}
}).listen(4177,'127.0.0.1');
