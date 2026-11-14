// Real Chromium + actual built login UI + real GoTrue + real M138 PostgREST.
// Local HTTPS only; actual auth-only landing, no school data or academic writer modes.
import https from 'node:https';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join,resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const browserRequire=createRequire(new URL('../tests/fixtures/m144a3s3f-playwright/package.json',import.meta.url));
const {chromium}=browserRequire('@playwright/test');
import {startPreviewStaffOidc,readPreviewConsentBinding,callbackPreviewStaffOidc,bootstrapPreviewStaffLogout,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import studentCollection from '../server/api/admin/students.js';
import studentDetail from '../server/api/admin/students/[id].js';
import studentStatus from '../server/api/admin/students/[id]/status.js';
import studentBootstrap from '../server/api/admin/staff-student-bootstrap.js';
import apiRouter from '../server/api/router.js';
const paths={start:'/api/admin/staff-oidc/start',binding:'/api/admin/staff-oidc/consent-binding',callback:'/api/admin/staff-oidc/callback',bootstrap:'/api/admin/staff-oidc/logout-bootstrap',logout:'/api/admin/staff-oidc/logout'};
const landing='/staff-preview/session',cookieName='__Host-jg_staff_session';
const font="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@700;800&family=JetBrains+Mono:wght@400;600&display=swap";
function check(ok,label){if(!ok)throw Error(label);}
const mark=s=>console.log('M144S3F_BROWSER '+s);
export async function runBrowserRehearsal({tmp,provider,app,client,user,unknown,denied,identity,deps,store,sql,value}){
 check(process.env.GITHUB_REPOSITORY==='geniushomeschooling26-afk/jurnalgenius-rehearsal'&&process.env.GITHUB_ACTIONS==='true'&&app==='https://localhost:49174'&&provider==='https://127.0.0.1:49173','S3F_BROWSER_GUARD');
 const out=join(tmp,'browser-dist'),off=join(tmp,'browser-off-dist');
 let buildDir=out;
 const buildEnv={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',GITHUB_REPOSITORY:process.env.GITHUB_REPOSITORY,GITHUB_ACTIONS:'true',JG_S3_BROWSER_FIXTURE:'synthetic-only',
 VITE_JG_ACADEMIC_AUTH_UI_MODE:'preview',VITE_JG_STAFF_OIDC_UI_MODE:'preview',VITE_JG_ACADEMIC_AUTH_ONLY_MODE:'preview',
 VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE:'preview',VITE_JG_ACADEMIC_AUTH_PROVIDER:provider,VITE_JG_ACADEMIC_AUTH_APP_ORIGIN:app,
 VITE_JG_ACADEMIC_AUTH_CLIENT_ID:client,VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_publishable_'+'S'.repeat(24)};
 execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/m144a3s3f-browser.vite.config.mjs','--outDir',out],{env:buildEnv,stdio:['ignore','pipe','pipe']});
 execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','tests/m144a3s3f-browser.vite.config.mjs','--outDir',off],{env:{...buildEnv,VITE_JG_ACADEMIC_AUTH_ONLY_MODE:''},stdio:['ignore','pipe','pipe']});
 mark('ACTUAL_UI_BUILD_PASS');
 const limiter=(req,res,opts)=>enforceRateLimit(req,res,opts,{consumeRateLimitImpl:async(_r,scope,limit,windowSeconds)=>value('consume_api_rate_limit',{p_key:'m144s3f-browser-'+scope,p_limit:limit,p_window_seconds:windowSeconds})});
 let exchanges=0,starts=0,bindingReads=0;
 const runtime={...deps,env:{...deps.env,...Object.fromEntries(Object.entries(buildEnv).filter(([k])=>k.startsWith('VITE_'))),JG_STAFF_OIDC_REPEAT_CONSENT_MODE:'preview',JG_STAFF_OIDC_AUTH_ONLY_MODE:'preview'},limiter,fetchImpl:async(u,o)=>{
  const url=new URL(u);check(url.origin===provider&&['/auth/v1/oauth/authorize','/auth/v1/oauth/token'].includes(url.pathname),'S3F_BROWSER_SERVER_PROVIDER');
  if(url.pathname.endsWith('/token'))exchanges++;else starts++;
  return fetch(u,o);
 }};
 const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon'};
 const handlers={[paths.start]:startPreviewStaffOidc,[paths.binding]:readPreviewConsentBinding,[paths.callback]:callbackPreviewStaffOidc,[paths.bootstrap]:bootstrapPreviewStaffLogout,[paths.logout]:logoutPreviewStaffOidc};
 const server=https.createServer({key:readFileSync(join(tmp,'tls.key')),cert:readFileSync(join(tmp,'tls.crt'))},async(req,res)=>{
  try{
   if(req.headers.host!==new URL(app).host||typeof req.url!=='string'||!req.url.startsWith('/')){res.writeHead(403);return res.end();}
   const u=new URL(req.url,app);
   if(u.origin!==app){res.writeHead(403);return res.end();}
   const studentId='20000000-0000-4000-8000-000000000001';
   const studentHandler=({'/api/admin/students':studentCollection,['/api/admin/students/'+studentId]:studentDetail,['/api/admin/students/'+studentId+'/status']:studentStatus,'/api/admin/staff-student-bootstrap':studentBootstrap})[u.pathname];
   const adminRoute=u.pathname.startsWith('/api/admin/')&&!handlers[u.pathname]&&!studentHandler;
   const handler=handlers[u.pathname]||studentHandler||(adminRoute?apiRouter:null);
   if(handler){
    req.query=adminRoute?{route:u.pathname.slice('/api/'.length)}:{};
    res.status=n=>{res.statusCode=n;return res;};
    res.json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));return res;};
    if(u.pathname===paths.binding)bindingReads++;
    return await handler(req,res,runtime);
   }
   if(req.method!=='GET'){res.writeHead(405);return res.end();}
   res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
   if(['/auth/staff-login','/oauth/consent',landing].includes(u.pathname)){res.writeHead(200,{'Content-Type':'text/html'});return res.end(readFileSync(join(buildDir,'index.html')));}
   if(u.pathname==='/favicon.ico'){res.writeHead(204);return res.end();}
   const file=resolve(buildDir,'.'+u.pathname);
   if(u.pathname.startsWith('/assets/')&&file.startsWith(resolve(buildDir)+sep)){
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});return res.end(readFileSync(file));
   }
   res.writeHead(404);res.end();
  }catch{if(!res.headersSent)res.writeHead(500);res.end();}
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(49174,'127.0.0.1',r);});
 let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
  const context=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'});
  const unexpected=[];
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.url()===font&&req.method()==='GET'&&req.resourceType()==='stylesheet')return route.fulfill({status:200,contentType:'text/css',body:'/* local font fixture */'});
   if([app,provider].includes(u.origin))return route.continue();
   unexpected.push(u.origin+u.pathname);return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);
  let providerPasswords=0,lastCallback=null,studentRequests=0,authRequests=0,otherAdminRequests=0;
  page.on('request',r=>{const u=new URL(r.url());if(u.origin===app&&(/^\/api\/admin\/students(?:\/|$)/.test(u.pathname)||u.pathname==='/api/admin/staff-student-bootstrap'))studentRequests++;if(u.origin===app&&u.pathname.startsWith('/api/admin/staff-oidc/'))authRequests++;else if(u.origin===app&&u.pathname.startsWith('/api/admin/')&&!/^\/api\/admin\/students(?:\/|$)/.test(u.pathname)&&u.pathname!=='/api/admin/staff-student-bootstrap')otherAdminRequests++;});
  page.on('request',req=>{const u=new URL(req.url());if(u.origin===provider&&u.pathname==='/auth/v1/token'&&u.search==='?grant_type=password')providerPasswords++;if(u.origin===app&&u.pathname===paths.callback)lastCallback=u.href;});
  const count=()=>Number(sql('select count(*) from public.m047_staff_sessions;'));
  const initial=count();
  buildDir=off;await page.goto(app+landing);await page.getByRole('heading',{name:'Sesi admin akademik belum tersedia'}).waitFor();
  check(authRequests===0&&studentRequests===0&&otherAdminRequests===0,'A4_DEFAULT_OFF_NETWORK');mark('A4_DEFAULT_OFF_AUTH_ONLY_PASS');
  buildDir=out;await page.goto(app+landing);await page.getByRole('alert').waitFor();
  check((await page.getByRole('alert').textContent()).includes('Sesi tidak dapat diverifikasi'),'A4_NO_SESSION_DENIED');
  async function begin(){
   await page.goto(app+'/auth/staff-login');
   await page.getByRole('link',{name:'Mulai login admin akademik'}).click();
   await page.waitForURL(u=>u.origin===app&&u.pathname==='/oauth/consent');
   const u=new URL(page.url());check(!!u.searchParams.get('authorization_id'),'S3F_BROWSER_AUTHORIZATION_ID');
   await page.getByLabel('Email admin akademik').waitFor();
   return u;
  }
  async function password(who){
   await page.getByLabel('Email admin akademik').fill(who.email);
   await page.getByLabel('Password',{exact:true}).fill(who.password);
   await page.getByRole('button',{name:'Masuk',exact:true}).click();
  }
  async function session(){
   await page.waitForURL(app+landing);
   await page.getByText('Sesi admin akademik terverifikasi.',{exact:true}).waitFor();
   check(studentRequests===0&&otherAdminRequests===0,'A4_NO_STUDENT_UI_REQUESTS');
   check(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0),'A4_NO_STORED_TOKENS');
   const jar=await context.cookies(app),c=jar.find(x=>x.name===cookieName);
   check(c?.httpOnly&&c.secure&&c.sameSite==='Strict'&&!jar.some(x=>x.name==='__Host-jg_staff_consent'||x.name==='jg_staff_oidc_attempt'),'S3F_BROWSER_COOKIE_CONTRACT');
   const digest=staffSessionDigestFromRequest({headers:{cookie:cookieName+'='+c.value}});
   const row=await store.resolve(digest);
   check(row?.staffId===identity.staffId&&row.role==='academic_admin','S3F_BROWSER_ACTUAL_DB_SESSION');
   return digest;
  }
  async function logout(digest){
   await page.getByRole('button',{name:'Keluar sesi',exact:true}).click();
   await page.getByText('Sesi telah dicabut.',{exact:true}).waitFor();
   check(await store.resolve(digest)===null&&!(await context.cookies(app)).some(c=>c.name===cookieName),'S3F_BROWSER_REAL_LOGOUT');
  }
  await begin();await password(user);
  await page.getByRole('heading',{name:'Izinkan autentikasi?'}).waitFor();
  check(await page.evaluate(()=>localStorage.length===0&&sessionStorage.length===0),'S3F_BROWSER_NO_PERSISTED_PROVIDER_TOKEN');
  await page.getByRole('button',{name:'Izinkan',exact:true}).click();
  const first=await session();check(count()===initial+1,'S3F_BROWSER_FIRST_SESSION_COUNT');
  const blocked=await page.evaluate(async()=>{const id='20000000-0000-4000-8000-000000000001';const requests=[['GET','/api/admin/students'],['POST','/api/admin/students'],['GET','/api/admin/students/'+id],['PATCH','/api/admin/students/'+id],['PATCH','/api/admin/students/'+id+'/status'],['GET','/api/admin/staff-student-bootstrap']];return Promise.all(requests.map(async([method,url])=>{const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store'});const j=await r.json();return r.status===503&&j.error?.code==='M144A4_AUTH_ONLY_STUDENT_DISABLED';}));});
  check(blocked.every(Boolean)&&studentRequests===6&&Number(sql('select count(*) from public.students;'))===0,'A4_STUDENT_ENDPOINTS_DENIED');studentRequests=0;mark('A4_WRITERS_OFF_STUDENT_ENDPOINTS_DENIED');
  const adminBlocked=await page.evaluate(async()=>Promise.all([['GET','/api/admin/dashboard'],['GET','/api/admin/teachers'],['GET','/api/admin/academic-session'],['POST','/api/admin/clean-reports']].map(async([method,url])=>{const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store'});const j=await r.json();return r.status===503&&j.error?.code==='M144A4_AUTH_ONLY_ADMIN_DISABLED';})));
  check(adminBlocked.every(Boolean)&&otherAdminRequests===4,'A4_ADMIN_DATA_ROUTES_DENIED');otherAdminRequests=0;mark('A4_ADMIN_DATA_ROUTES_DENIED');
  await logout(first);mark('FIRST_LOGIN_AND_LOGOUT_PASS');
  await begin();await password(user);
  const second=await session();
  check(second!==first&&await store.resolve(first)===null&&count()===initial+2,'S3F_BROWSER_REPEAT_NEW_SESSION');
  check(exchanges===2&&starts===2&&bindingReads===2&&providerPasswords===2,'S3F_BROWSER_REPEAT_ACTUAL_PROVIDER');
  const saved=lastCallback;check(typeof saved==='string','S3F_BROWSER_CAPTURE_CALLBACK');
  const replay=await page.goto(saved);check(replay?.status()===401&&exchanges===2&&count()===initial+2,'S3F_BROWSER_REPLAY_DENIED');
  await page.goto(app+landing);await logout(second);
  await page.goto(app+landing);await page.getByRole('alert').waitFor();
  check(studentRequests===0&&otherAdminRequests===0,'A4_AUTH_ONLY_NO_DATA_API');mark('A4_AUTH_ONLY_ACTUAL_UI_SESSION_REVOCATION_PASS');
  mark('REPEAT_LOGIN_NEW_SESSION_REPLAY_AND_LOGOUT_PASS');
  // Unbound authorization ID: server ticket mismatch, before SDK password request.
  const valid=await begin();valid.searchParams.set('authorization_id',crypto.randomUUID());
  await page.goto(valid.href);await password(user);
  await page.getByRole('alert').waitFor();check(providerPasswords===2&&exchanges===2,'S3F_BROWSER_FOREIGN_AUTHORIZATION_ID');
  mark('FOREIGN_AUTHORIZATION_ID_DENIED_BEFORE_PASSWORD');
  // Fresh signed ticket but callback state forged: no provider exchange.
  await begin();
  const forged=await page.goto(app+paths.callback+'?code=synthetic-forged&state='+'X'.repeat(43));
  check(forged?.status()===401&&exchanges===2,'S3F_BROWSER_WRONG_STATE');
  mark('FORGED_STATE_DENIED_BEFORE_EXCHANGE');
  // Real user with forged metadata but no staff record.
  await begin();await password(unknown);
  await page.getByRole('heading',{name:'Izinkan autentikasi?'}).waitFor();
  await page.getByRole('button',{name:'Izinkan',exact:true}).click();
  await page.waitForURL(u=>u.origin===app&&u.pathname===paths.callback);
  check(!(await context.cookies(app)).some(c=>c.name===cookieName)&&count()===initial+2&&exchanges===3,'S3F_BROWSER_UNKNOWN_STAFF');
  mark('UNKNOWN_STAFF_REAL_TOKEN_DENIED');
  await begin();await password(denied);
  await page.getByRole('heading',{name:'Izinkan autentikasi?'}).waitFor();
  await page.getByRole('button',{name:'Tolak',exact:true}).click();
  await page.getByRole('alert').waitFor();
  check((await page.getByRole('alert').textContent()).includes('Permintaan ditolak')&&exchanges===3&&count()===initial+2,'S3F_BROWSER_REAL_CONSENT_DENIAL');
  mark('EXPLICIT_DENIAL_NO_SESSION');
  // Another browser lacks both HttpOnly cookies even with the real authorization ID.
  await context.clearCookies();
  await page.goto(valid.href);await password(user);await page.getByRole('alert').waitFor();
  check(providerPasswords===4&&exchanges===3&&count()===initial+2&&!unexpected.length,'S3F_BROWSER_MISSING_TICKET_OR_NETWORK');
  mark('MISSING_TICKET_DENIED_NO_OUTBOUND_NETWORK');
  await context.close();
  mark('REAL_CHROMIUM_FIRST_REPEAT_LOGOUT_NEGATIVES_PASS');
 }finally{
  if(browser)await browser.close();
  server.closeAllConnections();await new Promise(r=>server.close(r));
 }
}
