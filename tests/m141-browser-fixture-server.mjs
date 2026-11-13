// SYNTHETIC loopback HTTPS ONLY. Actual handlers; in-memory DB simulation.
import https from 'node:https';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {executeCounselorLifecycleM141} from '../server/api/_lib/counselorLifecycleM141.js';
import {executeCounselorWriterM140} from '../server/api/_lib/counselorWriterM140.js';
import {createAdminPasswordHash} from '../server/api/_lib/adminPassword.js';
if(process.env.JG_M131_LOCAL_FIXTURE!=='synthetic-only'||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.VERCEL_ENV)throw Error('M141_SYNTHETIC_LOCAL_TLS_ONLY');
const origin='https://127.0.0.1:4175',base=resolve('dist'),sessions=new Set(),hash=createAdminPasswordHash('M141-browser-synthetic');
const student='20000000-0000-4000-8000-000000000141';let report=null;
const env={JG_COUNSELOR_SESSION_MODE:'preview',JG_COUNSELOR_WRITE_MODE:'preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'X'.repeat(40),JG_COUNSELOR_WRITE_ORIGIN:origin,JG_COUNSELOR_WRITE_CSRF_SECRET:'M141-local-only-secret-'.repeat(3)};
async function rest(path,o){
 const p=JSON.parse(o.body);let b=null;
 if(path==='rpc/m141_session'){
  if(p.p_action==='lookup')b=p.p_login==='synthetic.counselor'?{passwordHash:hash}:null;
  if(p.p_action==='issue'&&p.p_hash===hash){sessions.add(p.p_digest);b={issued:true,expiresAt:new Date(Date.now()+14400000).toISOString()};}
  if(p.p_action==='revoke'){sessions.delete(p.p_digest);b={revoked:true};}
 }else if(path==='rpc/m141_read'&&sessions.has(p.p_digest)){
  if(p.p_action==='bootstrap')b={authenticated:true};
  else if(p.p_month==='2027-01-01'&&(!p.p_student||p.p_student===student))b={rows:[{studentId:student,name:'Siswa Sintetis 141',month:'2027-01',report}],nextCursor:null};
  else if(!p.p_student)b={rows:[],nextCursor:null};
 }else if(path==='rpc/m140_guarded_counselor_write'){
  const v=p.p_payload;b={success:false,code:'COUNSELOR_SCOPE_DENIED'};
  if(sessions.has(p.p_session_digest)){
   if(p.p_action==='create'&&v.studentId===student&&v.month==='2027-01-01'&&!report)report={id:'50000000-0000-4000-8000-000000000141',studentId:student,month:'2027-01',version:1,status:'draft',behaviorDescription:v.behaviorDescription,followUpPlan:v.followUpPlan,revisionNote:'',updatedAt:new Date().toISOString()};
   else if(report&&v.reportId===report.id&&v.expectedVersion===report.version&&report.status==='draft')report={...report,version:report.version+1,status:p.p_action==='submit'?'submitted':'draft',behaviorDescription:v.behaviorDescription??report.behaviorDescription,followUpPlan:v.followUpPlan??report.followUpPlan,updatedAt:new Date().toISOString()};
   else return {ok:true,status:200,json:async()=>({success:false,code:'VERSION_CONFLICT'})};
   b={success:true,gateRevision:report.version,data:report};
  }
 }
 return {ok:true,status:200,json:async()=>b};
}
const server=https.createServer({key:await readFile(process.env.JG_M131_TLS_KEY),cert:await readFile(process.env.JG_M131_TLS_CERT)},async(req,res)=>{
 try{
  if(req.headers.host!=='127.0.0.1:4175'){res.writeHead(403);return res.end();}
  res.status=n=>{res.statusCode=n;return res;};res.json=b=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(b));return res;};
  const url=new URL(req.url,origin);req.query={};
  if(req.url.startsWith('/api/')){
   const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>32768){res.statusCode=413;return res.end();}parts.push(part);}
   if(parts.length)req.body=JSON.parse(Buffer.concat(parts).toString());
   if(url.pathname.startsWith('/api/counselor/reports')){
    const id=url.pathname.split('/')[4];if(id)req.query.id=id;
    return await executeCounselorWriterM140(req,res,{env,rest,limiter:async()=>true});
   }
   return await executeCounselorLifecycleM141(req,res,{env,rest,limiter:async()=>true});
  }
  let file=url.pathname.startsWith('/assets/')?resolve(base,'.'+url.pathname):resolve(base,'index.html');
  if(!file.startsWith(base+sep))throw Error('path');
  const bytes=await readFile(file);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[extname(file)]||'application/octet-stream');res.end(bytes);
 }catch{if(!res.headersSent){res.statusCode=503;res.end();}else res.destroy();}
});
server.listen(4175,'127.0.0.1');
