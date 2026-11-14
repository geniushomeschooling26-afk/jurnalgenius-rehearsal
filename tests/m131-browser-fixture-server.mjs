// M-131 test fixture ONLY: HTTPS localhost + actual M-127/128/129/130 handlers
// with synthetic, in-memory RPC responses. NO real IdP, PostgREST or school DB.
// This file is not imported by any production entrypoint.
import https from 'node:https';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {executePreviewStaffStudentM130Bootstrap}
  from '../server/api/_lib/staffStudentBootstrapM130.js';
import {executePreviewStaffStudentM129List}
  from '../server/api/_lib/staffStudentListM129.js';
import {executePreviewStaffStudentM128Read}
  from '../server/api/_lib/staffStudentReadM128.js';
import {executePreviewStaffStudentM127Mutation}
  from '../server/api/_lib/staffStudentMutationM127.js';

import {startPreviewStaffOidc,bootstrapPreviewStaffLogout,logoutPreviewStaffOidc}
  from '../server/api/_lib/staffOidcPreviewRoutes.js';

const PORT=4173,HOST='127.0.0.1',ORIGIN='https://127.0.0.1:4173';
const KEY=process.env.JG_M131_TLS_KEY,CERT=process.env.JG_M131_TLS_CERT;
if(process.env.VERCEL_ENV||process.env.SUPABASE_URL||
  process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||
  process.env.PGPASSWORD||!KEY||!CERT||
  process.env.JG_M131_LOCAL_FIXTURE!=='synthetic-only')
  throw Error('M131_SYNTHETIC_LOCAL_TLS_ONLY');
const base=resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
const TOKEN=Buffer.alloc(32,131).toString('base64url');
const STAFF_COOKIE='__Host-jg_staff_session';
const SESSION_DIGEST=createHash('sha256')
  .update('jurnalgenius:staff-session:v1:'+TOKEN).digest('hex');
const ACTOR='47000000-0000-4000-8000-000000000001';
const SECRET='M131-FIXTURE-ONLY-SECRET-DO-NOT-REUSE-'.repeat(2);
const FIXTURE_KEY='m131-only-local-synthetic-control';
const USER_ID=i=>'20000000-0000-4000-8000-'+String(i).padStart(12,'0');
const HIDDEN_ID=USER_ID(999);
const env=Object.freeze({
  VERCEL_ENV:'preview',
  JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',
  JG_STAFF_STUDENT_LIST_MODE:'preview',
  JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',
  JG_STAFF_STUDENT_CUTOVER:'preview',
  JG_STAFF_OIDC_MODE:'preview',
  JG_STAFF_MASTER_CSRF_SECRET:'M133-FIXTURE-ONLY-LOGOUT-KEY-'.repeat(2),
  JG_STAFF_OIDC_ISSUER:'https://127.0.0.2:4174',
  JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:'https://127.0.0.2:4174/authorize',
  JG_STAFF_OIDC_TOKEN_ENDPOINT:'https://127.0.0.2:4174/token',
  JG_STAFF_OIDC_CLIENT_ID:'m133-synthetic-browser',
  JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[{kid:'test-only'}]}),
  JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_CSRF_SECRET:SECRET,
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40), // NONWORKING fake
});
const state={};
function reset(){
  state.active=true;state.role='academic_admin';
  state.revoked=new Set();
  state.rows=new Map();
  for(let i=1;i<=23;i++){
    const name='Siswa Sintetis '+String(i).padStart(2,'0');
    state.rows.set(USER_ID(i),{
      id:USER_ID(i),code:'SIM-'+String(i).padStart(2,'0'),
      name,level:'SD',category:'SD',displayAll:i%2===0,
      isActive:true,createdAt:'2026-11-10T00:00:00+00:00',
      updatedAt:'2026-11-10T00:00:00+00:00',revision:5,
    });
  }
  state.rows.set(HIDDEN_ID,{
    id:HIDDEN_ID,code:'SIM-HIDDEN',name:'Siswa Rahasia Tanpa Izin',
    level:'SD',category:'SD',displayAll:false,isActive:true,
    createdAt:'2026-11-10T00:00:00+00:00',
    updatedAt:'2026-11-10T00:00:00+00:00',revision:5,
  });
  state.requests=[];state.writes=0;state.audits=0;
}
reset();
function sessionValid(digest){
  return state.active&&state.role==='academic_admin'&&
    digest===SESSION_DIGEST;
}
function getVisible(id){
  if(id===HIDDEN_ID||state.revoked.has(id))return null;
  return state.rows.get(id)||null;
}
function publicRow(row){
  const {revision,...rest}=row;return {...rest};
}
function listRow(row){
  return {id:row.id,code:row.code,name:row.name,
    level:row.level,category:row.category,
    isActive:row.isActive,expectedRevision:row.revision};
}
function rpc(path,opts){
  const arg=JSON.parse(opts.body);
  state.requests.push({rpc:path,action:arg.p_action??null});
  let body,status=200;
  if(path==='rpc/m134_student_bootstrap_for_staff'){
    body=sessionValid(arg.p_session_digest)?
      {actorId:ACTOR,role:'academic_admin'}:null;
  }else if(path==='rpc/m129_scoped_student_list'){
    if(!sessionValid(arg.p_session_digest)){
      body={success:false,code:'STAFF_SCOPE_DENIED'};
    }else{
      const rows=[...state.rows.values()]
        .filter(r=>getVisible(r.id)&&
          (arg.p_cursor===null||r.id>arg.p_cursor))
        .sort((a,b)=>a.id.localeCompare(b.id));
      const visible=rows.slice(0,arg.p_page_size);
      const hasMore=rows.length>visible.length;
      body={success:true,actorId:ACTOR,masterEpoch:12,
        records:visible.map(listRow),hasMore,
        nextCursor:hasMore?visible.at(-1).id:null};
    }
  }else if(path==='rpc/m128_scoped_student_read'){
    const row=sessionValid(arg.p_session_digest)?
      getVisible(arg.p_student_id):null;
    body=row?{success:true,actorId:ACTOR,
      studentId:row.id,masterEpoch:12,gateRevision:row.revision,
      studentRecord:publicRow(row)}
      :{success:false,code:'STAFF_SCOPE_DENIED'};
  }else if(path==='rpc/m126_guarded_student_mutate'){
    const row=sessionValid(arg.p_session_digest)?
      getVisible(arg.p_student_id):null;
    if(!row)body={success:false,code:'STAFF_SCOPE_DENIED'};
    else if(arg.p_expected_revision!==row.revision)
      body={success:false,code:'STALE_REVISION'};
    else if(arg.p_action==='update'){
      for(const [key,v] of [['code',arg.p_code],['name',arg.p_name],
        ['level',arg.p_level],['category',arg.p_category],
        ['displayAll',arg.p_display_all]])row[key]=v;
      row.revision++;row.updatedAt='2026-11-10T01:00:00+00:00';
      state.writes++;state.audits++;
      body={success:true,actorId:ACTOR,studentId:row.id,
        masterEpoch:12,gateRevision:row.revision,action:'update',
        studentRecord:publicRow(row)};
    }else if(arg.p_action==='status'&&
      row.isActive!==arg.p_is_active){
      row.isActive=arg.p_is_active;
      row.revision++;row.updatedAt='2026-11-10T02:00:00+00:00';
      state.writes++;state.audits++;
      body={success:true,actorId:ACTOR,studentId:row.id,
        masterEpoch:12,gateRevision:row.revision,action:'status',
        studentRecord:publicRow(row)};
    }else body={success:false,code:'NO_CHANGE'};
  }else throw Error('M131_UNKNOWN_SYNTHETIC_RPC');
  return {status,ok:status===200,json:async()=>body};
}
async function bodyOf(request){
  const chunks=[];let length=0;
  for await(const chunk of request){
    length+=chunk.length;
    if(length>16384)throw Error('M131_BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  return length?JSON.parse(Buffer.concat(chunks).toString('utf8')):undefined;
}
function sendJson(res,status,body){
  res.writeHead(status,{
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store, private',
    'X-Content-Type-Options':'nosniff',
  });res.end(JSON.stringify(body));
}
function responseBridge(res){
  return {
    statusCode:200,headersSent:false,writableEnded:false,
    setHeader(name,value){res.setHeader(name,value);},
    getHeader(name){return res.getHeader(name);},
    status(value){this.statusCode=value;return this;},
    json(value){
      this.headersSent=true;this.writableEnded=true;
      sendJson(res,this.statusCode,value);return this;
    },
    end(){this.headersSent=true;this.writableEnded=true;res.writeHead(this.statusCode);res.end();return this;},
  };
}
function mime(path){
  return ({'.js':'application/javascript; charset=utf-8',
    '.css':'text/css; charset=utf-8',
    '.html':'text/html; charset=utf-8',
    '.svg':'image/svg+xml',
    '.png':'image/png','.jpg':'image/jpeg',
    '.woff2':'font/woff2','.ico':'image/x-icon'})[extname(path)]
    ||'application/octet-stream';
}
async function staticFile(path,res){
  const candidate=resolve(base,'.'+(path==='/'?'/index.html':path));
  if(candidate!==base&&!candidate.startsWith(base+sep)){
    return sendJson(res,404,{success:false});
  }
  let target=candidate;
  try{
    const info=await stat(target);
    if(!info.isFile())target=resolve(base,'index.html');
  }catch{
    if(path.startsWith('/assets/')||path.includes('.')){
      return sendJson(res,404,{success:false});
    }
    target=resolve(base,'index.html');
  }
  const data=await readFile(target);
  res.writeHead(200,{'Content-Type':mime(target),
    'Cache-Control':target.endsWith('.html')?'no-store':'max-age=30',
    'X-Content-Type-Options':'nosniff'});
  res.end(data);
}
const server=https.createServer({
  key:await readFile(KEY),cert:await readFile(CERT),
},async(req,res)=>{
  try{
    const url=new URL(req.url,ORIGIN);
    if(url.pathname==='/__m131/health'){
      return sendJson(res,200,{synthetic:true});
    }
    if(url.pathname.startsWith('/__m131/')){
      if(req.method!=='POST'||req.headers['x-m131-test-key']!==FIXTURE_KEY){
        return sendJson(res,403,{success:false});
      }
      const command=await bodyOf(req);
      if(url.pathname==='/__m131/session'){
        if(command?.mode==='reset')reset();
        res.setHeader('Set-Cookie',STAFF_COOKIE+'='+TOKEN+
          '; Path=/; HttpOnly; Secure; SameSite=Strict');
        return sendJson(res,200,{success:true});
      }
      if(url.pathname==='/__m131/control'){
        if(command?.action==='reset')reset();
        else if(command?.action==='expire')state.active=false;
        else if(command?.action==='restore')state.active=true;
        else if(command?.action==='revoke')state.revoked.add(
          command.studentId||USER_ID(1));
        else if(command?.action==='bump'){
          const row=state.rows.get(command.studentId||USER_ID(1));
          if(row)row.revision++;
        }else if(command?.action==='auditor')state.role='academic_auditor';
        else if(command?.action!=='stats')
          return sendJson(res,422,{success:false});
        return sendJson(res,200,{
          active:state.active,role:state.role,writes:state.writes,
          audits:state.audits,
          requests:state.requests.map(r=>({...r})),
        });
      }
      return sendJson(res,404,{success:false});
    }
    if(url.pathname.startsWith('/api/')){
      const method=req.method,path=url.pathname;
      let handler,query={};
      if(path==='/api/admin/staff-oidc/start'){
        handler=startPreviewStaffOidc;
      }else if(path==='/api/admin/staff-oidc/logout-bootstrap'){
        handler=bootstrapPreviewStaffLogout;
      }else if(path==='/api/admin/staff-oidc/logout'){
        handler=logoutPreviewStaffOidc;
      }else if(path==='/api/admin/staff-student-bootstrap'){
        handler=executePreviewStaffStudentM130Bootstrap;
      }else if(path==='/api/admin/students'&&method==='GET'){
        handler=executePreviewStaffStudentM129List;
        query=Object.fromEntries(url.searchParams);
      }else{
        const match=/^\/api\/admin\/students\/([0-9a-f-]{36})(\/status)?$/.exec(path);
        if(!match)return sendJson(res,404,{success:false});
        query={id:match[1]};
        handler=method==='GET'&&match[2]===undefined?
          executePreviewStaffStudentM128Read:
          executePreviewStaffStudentM127Mutation;
      }
      const body=(method==='GET')?undefined:await bodyOf(req);
      const expressLike={method,url:req.url,query,body,headers:req.headers};
      return await handler(expressLike,responseBridge(res),{
        env,rest:rpc,limiter:async()=>true,fixture:'m131',
        attemptStore:{async createIfAbsent(){return true;}},
        sessionStore:{
          async resolve(digest){
            return sessionValid(digest)?{staffId:ACTOR,role:state.role}:null;
          },
          async revoke(digest){
            if(!sessionValid(digest))return false;
            state.active=false;return true;
          },
        },
      });
    }
    if(req.method!=='GET')return sendJson(res,405,{success:false});
    return await staticFile(url.pathname,res);
  }catch(error){
    // Synthetic-only logs: never include credentials, tokens or row bodies.
    process.stderr.write('M131_FIXTURE_RESPONSE_ERROR '+error.name+'\n');
    if(!res.headersSent)sendJson(res,503,{success:false});
    else res.destroy();
  }
});
// M-133: a second, distinct HTTPS loopback origin models the provider.
// The browser can follow a real redirect; no external DNS or HTTP is used.
// Only the authorize boundary is simulated; actual signed callback is tested
// separately through the real consolidated router in the Node contracts.
const idp=https.createServer({
  key:await readFile(KEY),cert:await readFile(CERT),
},(req,res)=>{
  const url=new URL(req.url,'https://127.0.0.2:4174');
  if(req.method!=='GET'||url.pathname!=='/authorize'
    ||req.headers.host!=='127.0.0.2:4174'
    ||String(req.headers.cookie||'').includes(STAFF_COOKIE+'=')){
    res.writeHead(403,{'Cache-Control':'no-store'});res.end('Synthetic IdP denied');return;
  }
  res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
  res.end('Synthetic IdP boundary');
});
await new Promise((resolve,reject)=>{
  idp.once('error',reject);idp.listen(4174,'127.0.0.2',resolve);
});
server.listen(PORT,HOST,()=>{
  process.stdout.write('M131 synthetic HTTPS fixture listening on 127.0.0.1:4173\n');
});
