// M-142B synthetic-only loopback HTTPS browser fixture; actual handler, simulated RPC.
import https from 'node:https';import crypto from 'node:crypto';import {readFile} from 'node:fs/promises';import {resolve,extname,sep} from 'node:path';
import {executeCounselorAdminM142} from '../server/api/_lib/counselorAdminM142.js';
if(process.env.JG_M131_LOCAL_FIXTURE!=='synthetic-only'||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.VERCEL_ENV)throw Error('M142_SYNTHETIC_LOCAL_TLS_ONLY');
const origin='https://127.0.0.1:4176',base=resolve('dist'),teacher='10000000-0000-4000-8000-000000000142',student='20000000-0000-4000-8000-000000000142';
const digest=crypto.createHash('sha256').update('jurnalgenius:staff-session:v1:m142'+'Z'.repeat(39)).digest('hex');
const env={JG_COUNSELOR_ADMIN_MODE:'preview',JG_STAFF_OIDC_MODE:'preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40),JG_COUNSELOR_ADMIN_CSRF_SECRET:'M142-local-synthetic-'.repeat(3),JG_COUNSELOR_ADMIN_ORIGIN:origin,JG_STAFF_OIDC_APP_ORIGIN:origin};
let account={login:null,enabled:null,revision:-1};const grants=new Map();let conflict=true;
const no=code=>({success:false,code}),ok=x=>({success:true,...x});
async function rest(path,o){
 const p=JSON.parse(o.body);let d=no('ADMIN_SCOPE_DENIED');
 if(p.p_digest===digest){
  if(path==='rpc/m142_admin_navigation'){
   if(p.p_action==='bootstrap')d=ok({role:'academic_admin'});
   else if(p.p_action==='teachers')d=ok({rows:[{id:teacher,name:'Konselor Sintetis 142',active:true}],nextCursor:null});
   else if(p.p_action==='students'&&p.p_teacher===teacher)d=ok({rows:[{id:student,name:'Siswa Sintetis 142',active:true}],nextCursor:null});
  }else if(path==='rpc/m142_admin'&&p.p_teacher===teacher){
   const g=grants.get(p.p_month)||{enabled:null,revision:-1};
   if(p.p_action==='read_account')d=ok({teacherId:teacher,...account});
   else if(p.p_action==='read_grant'&&p.p_student===student)d=ok({teacherId:teacher,studentId:student,month:p.p_month.slice(0,7),...g});
   else if(p.p_action==='grant'&&p.p_student===student&&account.enabled){
    if(p.p_expected!==g.revision)d=no('STALE_REVISION');
    else if(p.p_month==='2027-04-01'&&conflict){conflict=false;d=no('STALE_REVISION');}
    else{const next={enabled:p.p_enabled,revision:g.revision+1};grants.set(p.p_month,next);d=ok({teacherId:teacher,...next});}
   }else if(p.p_expected!==account.revision)d=no('STALE_REVISION');
   else if(p.p_action==='provision'&&account.revision===-1&&p.p_hash?.startsWith('scrypt-v1:')){account={login:p.p_login,enabled:false,revision:0};d=ok({teacherId:teacher,enabled:false,revision:0});}
   else if(p.p_action==='status'&&account.revision>=0){account={...account,enabled:p.p_enabled,revision:account.revision+1};d=ok({teacherId:teacher,enabled:account.enabled,revision:account.revision});}
   else if(p.p_action==='reset'&&account.revision>=0&&p.p_hash?.startsWith('scrypt-v1:')){account={...account,revision:account.revision+1};d=ok({teacherId:teacher,enabled:account.enabled,revision:account.revision});}
  }
 }
 return {ok:true,status:200,json:async()=>d};
}
https.createServer({key:await readFile(process.env.JG_M131_TLS_KEY),cert:await readFile(process.env.JG_M131_TLS_CERT)},async(req,res)=>{
 try{if(req.headers.host!=='127.0.0.1:4176'){res.writeHead(403);return res.end();}
 res.status=n=>{res.statusCode=n;return res;};res.json=b=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(b));return res;};req.query={};
 if(req.url.startsWith('/api/')){const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>4096){res.statusCode=413;return res.end();}parts.push(part);}if(parts.length)req.body=JSON.parse(Buffer.concat(parts).toString());return await executeCounselorAdminM142(req,res,{env,rest,limiter:async()=>true});}
 const u=new URL(req.url,origin);const file=u.pathname.startsWith('/assets/')?resolve(base,'.'+u.pathname):resolve(base,'index.html');if(!file.startsWith(base+sep))throw Error('path');const bytes=await readFile(file);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[extname(file)]||'application/octet-stream');res.end(bytes);
 }catch{if(!res.headersSent){res.statusCode=503;res.end();}else res.destroy();}
}).listen(4176,'127.0.0.1');
