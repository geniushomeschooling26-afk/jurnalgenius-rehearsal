import {executeTeacherAdminM143} from '../server/api/_lib/teacherAdminM143.js';
// No mocked RPCs. Actual production-candidate handlers, isolated clean PostgREST transport.
import https from 'node:https';import crypto from 'node:crypto';import {readFile} from 'node:fs/promises';import {resolve,sep,extname} from 'node:path';
import {executeTeacherJournalM143} from '../server/api/_lib/teacherJournalM143.js';
import {executeCleanReports} from '../server/api/_lib/cleanReportsM143.js';
import {executeCounselorLifecycleM141} from '../server/api/_lib/counselorLifecycleM141.js';
import {executeCounselorWriterM140} from '../server/api/_lib/counselorWriterM140.js';
import {executePreviewStaffStudentM130Bootstrap} from '../server/api/_lib/staffStudentBootstrapM130.js';
import {executePreviewStaffStudentM129List} from '../server/api/_lib/staffStudentListM129.js';
import {bootstrapPreviewStaffLogout,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {env as reportEnv} from './m143e-clean-http-harness.mjs';
import {env as teacherEnv} from './m143g-teacher-harness.mjs';
const remote=process.env.JG_M143_TEST_BASE,secret=process.env.JG_M143_JWT_SECRET;
if(process.env.JG_M143_LOCAL_FIXTURE!=='synthetic-only'||remote!=='http://m143-rest:3001'||!/^[a-f0-9]{64}$/.test(secret||'')||['SUPABASE_URL','SUPABASE_SECRET_KEY','DATABASE_URL','VERCEL_ENV'].some(k=>process.env[k]))throw Error('M143D4_ISOLATED_ONLY');
const origin='https://127.0.0.1:4178',base=resolve('dist');
const env={...reportEnv,...teacherEnv,JG_TEACHER_ADMIN_MODE:'preview',JG_TEACHER_ADMIN_ORIGIN:origin,JG_TEACHER_ADMIN_CSRF_SECRET:'synthetic-teacher-admin-'.repeat(4),JG_STAFF_OIDC_APP_ORIGIN:origin,JG_STAFF_REPORT_ORIGIN:origin,JG_TEACHER_JOURNAL_ORIGIN:origin,JG_STAFF_STUDENT_ORIGIN:origin,JG_STAFF_STUDENT_CSRF_SECRET:'synthetic-student-d4-'.repeat(4),JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',JG_STAFF_STUDENT_LIST_MODE:'preview',JG_STAFF_STUDENT_READ_MODE:'preview',JG_STAFF_STUDENT_MUTATION_MODE:'preview',JG_STAFF_MASTER_CSRF_SECRET:'synthetic-master-d4-'.repeat(4),JG_STAFF_OIDC_ISSUER:origin+'/auth/v1',JG_STAFF_OIDC_CLIENT_ID:'synthetic-client',JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:origin+'/auth/v1/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:origin+'/auth/v1/oauth/token',JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[{kty:'RSA',kid:'synthetic'}]}),JG_COUNSELOR_SESSION_MODE:'preview',JG_COUNSELOR_WRITE_MODE:'preview',JG_COUNSELOR_WRITE_ORIGIN:origin,JG_COUNSELOR_WRITE_CSRF_SECRET:'synthetic-counselor-d4-'.repeat(4)};
function jwt(){const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({role:'service_role',exp:Math.floor(Date.now()/1000)+120})).toString('base64url');return a+'.'+b+'.'+crypto.createHmac('sha256',secret).update(a+'.'+b).digest('base64url');}
function rest(path,o={}){if(!/^rpc\/[a-z0-9_]+$/.test(path)||o.method!=='POST')throw Error('M143D4_RPC_ONLY');return fetch(remote+'/'+path,{method:'POST',body:o.body,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt()},redirect:'error',signal:AbortSignal.timeout(15000)});}
const limiter=(req,res,o)=>enforceRateLimit(req,res,o,{consumeRateLimitImpl:async(_q,scope,limit,windowSeconds)=>{const r=await rest('rpc/consume_api_rate_limit',{method:'POST',body:JSON.stringify({p_key:'m143d4:'+scope,p_limit:limit,p_window_seconds:windowSeconds})});if(!r.ok)throw Error('RATE_DB');return r.json();}});
const handlers={env,rest,limiter};
https.createServer({key:await readFile(process.env.JG_M131_TLS_KEY),cert:await readFile(process.env.JG_M131_TLS_CERT)},async(req,res)=>{
 try{
  if(req.headers.host!=='127.0.0.1:4178'){res.writeHead(403);return res.end();}
  res.status=n=>{res.statusCode=n;return res;};res.json=b=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(b));return res;};res.send=b=>{res.end(b);return res;};
  const u=new URL(req.url,origin);req.query=Object.fromEntries(u.searchParams);
  if(u.pathname.startsWith('/api/')){
   const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>32768){res.statusCode=413;return res.end();}parts.push(part);}if(parts.length)req.body=JSON.parse(Buffer.concat(parts).toString());
   const path=u.pathname;
   if(['/api/admin/teacher-administration','/api/admin/teacher-administration/bootstrap'].includes(path))return await executeTeacherAdminM143(req,res,handlers);
   if(['/api/teacher/journal','/api/teacher/journal/bootstrap'].includes(path))return await executeTeacherJournalM143(req,res,handlers);
   if(['/api/admin/clean-reports','/api/admin/clean-reports/bootstrap'].includes(path))return await executeCleanReports(req,res,handlers);
   if(path==='/api/admin/staff-student-bootstrap')return await executePreviewStaffStudentM130Bootstrap(req,res,handlers);
   if(path==='/api/admin/students')return await executePreviewStaffStudentM129List(req,res,handlers);
   if(path==='/api/admin/staff-oidc/logout-bootstrap')return await bootstrapPreviewStaffLogout(req,res,{...handlers,fixture:'m143i-logout'});
   if(path==='/api/admin/staff-oidc/logout')return await logoutPreviewStaffOidc(req,res,{...handlers,fixture:'m143i-logout'});
   if(['/api/counselor/login','/api/counselor/bootstrap','/api/counselor/logout','/api/counselor/scoped-read'].includes(path))return await executeCounselorLifecycleM141(req,res,handlers);
   const match=path.match(/^\/api\/counselor\/reports\/([a-f0-9-]{36})(?:\/submit)?$/);
   if(path==='/api/counselor/reports'||match){if(match)req.query.id=match[1];return await executeCounselorWriterM140(req,res,handlers);}
   res.statusCode=403;return res.json({success:false,error:{code:'M143D4_ROUTE_DENIED'}});
  }
  const file=u.pathname.startsWith('/assets/')||u.pathname==='/genius-homeschooling-logo.png'?resolve(base,'.'+u.pathname):resolve(base,'index.html');if(!file.startsWith(base+sep))throw Error('path');const bytes=await readFile(file);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png'})[extname(file)]||'application/octet-stream');res.end(bytes);
 }catch{if(!res.headersSent){res.statusCode=503;res.end();}else res.destroy();}
}).listen(4178,'127.0.0.1');
