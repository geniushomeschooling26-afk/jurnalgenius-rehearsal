import test from 'node:test';
import assert from 'node:assert/strict';
import {exactStaffOidcTarget,authOnlyReady,authOnlyRequestMatches,denyAuthOnlyStudent,denyAuthOnlyAdmin,HOSTED_PROVIDER,HOSTED_APP} from '../server/api/_lib/staffOidcAuthOnlyM144A4.js';
import {startPreviewStaffOidc,bootstrapPreviewStaffLogout,callbackPreviewStaffOidc,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {staffSessionDigestFromRequest,makeStaffLogoutCsrfToken} from '../server/api/_lib/staffIndividualSession.js';
import {academicConsentConfig} from '../src/features/admin/auth/supabaseAcademicConsent.js';
import {authOnlyUiEnabled,checkAuthOnlySession,logoutAuthOnlySession} from '../src/features/admin/auth/academicAuthOnlyApi.js';
import collection from '../server/api/admin/students.js';
import detail from '../server/api/admin/students/[id].js';
import status from '../server/api/admin/students/[id]/status.js';
import bootstrap from '../server/api/admin/staff-student-bootstrap.js';
import router from '../server/api/router.js';
const issuer=HOSTED_PROVIDER+'/auth/v1',client='synthetic-a4-client';
const location={origin:HOSTED_APP,pathname:'/staff-preview/session',search:'',hash:''};
const ui={VITE_JG_ACADEMIC_AUTH_UI_MODE:'preview',VITE_JG_STAFF_OIDC_UI_MODE:'preview',VITE_JG_ACADEMIC_AUTH_ONLY_MODE:'preview',VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE:'preview',VITE_JG_ACADEMIC_AUTH_PROVIDER:HOSTED_PROVIDER,VITE_JG_ACADEMIC_AUTH_APP_ORIGIN:HOSTED_APP,VITE_JG_ACADEMIC_AUTH_CLIENT_ID:client,VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_publishable_'+'S'.repeat(24)};
const env={...ui,VERCEL_ENV:'preview',SUPABASE_URL:HOSTED_PROVIDER,SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),JG_STAFF_MASTER_CSRF_SECRET:'C'.repeat(48),JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_REPEAT_CONSENT_MODE:'preview',JG_STAFF_OIDC_AUTH_ONLY_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:HOSTED_APP,JG_STAFF_OIDC_ISSUER:issuer,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',JG_STAFF_OIDC_CLIENT_ID:client,JG_STAFF_OIDC_PINNED_JWKS_JSON:'{"keys":[{}]}'};
const legacy={...env};delete legacy.JG_STAFF_OIDC_AUTH_ONLY_MODE;delete legacy.VITE_JG_ACADEMIC_AUTH_ONLY_MODE;
const cookie='__Host-jg_staff_session='+Buffer.alloc(32,7).toString('base64url');
function response(){const h=new Map();return {statusCode:200,setHeader(k,v){h.set(k.toLowerCase(),v);},getHeader(k){return h.get(k.toLowerCase());},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},end(){return this;}};}
const req=(url,extra={},method='GET')=>({method,url,query:{},headers:{host:new URL(HOSTED_APP).host,'sec-fetch-site':'same-origin','x-jg-staff-auth':'preview','x-jg-staff-auth-only':'preview',...extra}});
const forbidden=async()=>{throw Error('unexpected transport');};
test('exact hosted target and matching browser configuration, default OFF and no writer UI coupling',()=>{
 assert.equal(exactStaffOidcTarget(env),true);assert.equal(authOnlyReady(env),true);assert.equal(exactStaffOidcTarget(legacy),true);
 assert.equal(academicConsentConfig(ui,HOSTED_APP)?.authOnly,true);
 assert.equal(authOnlyUiEnabled(ui,location),true);
 for(const e of [{},{...ui,VITE_JG_ACADEMIC_AUTH_ONLY_MODE:undefined},{...ui,VITE_JG_STAFF_STUDENT_UI_MODE:'preview'},{...ui,VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE:undefined},{...ui,VITE_JG_TEACHER_ADMIN_UI_MODE:'preview'}])assert.equal(authOnlyUiEnabled(e,location),false);
 assert.equal(authOnlyUiEnabled(ui,{...location,search:'?next=/admin'}),false);
 assert.equal(authOnlyUiEnabled(ui,{...location,hash:'#token'}),false);
 assert.equal(authOnlyUiEnabled(ui,{...location,origin:'https://wrong.example.invalid'}),false);
 assert.equal(exactStaffOidcTarget({...env,JG_STAFF_OIDC_AUTH_ONLY_MODE:undefined}),false);
 assert.equal(exactStaffOidcTarget({...env,VITE_JG_ACADEMIC_AUTH_ONLY_MODE:undefined}),false);
});
test('foreign issuer, cross-project provider, wrong endpoint/origin and invalid flags reject before DB or fetch',async()=>{
 const changes=[{JG_STAFF_OIDC_ISSUER:'https://foreign.example.invalid/auth/v1',JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:'https://foreign.example.invalid/auth/v1/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:'https://foreign.example.invalid/auth/v1/oauth/token'},{SUPABASE_URL:'https://other.supabase.co'},{JG_STAFF_OIDC_ISSUER:issuer+'/'},{JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/token'},{JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize?x=1'},{JG_STAFF_OIDC_APP_ORIGIN:'https://wrong.example.invalid'},{JG_STAFF_OIDC_AUTH_ONLY_MODE:'wrong'},{JG_STAFF_OIDC_REPEAT_CONSENT_MODE:undefined},{VITE_JG_ACADEMIC_AUTH_CLIENT_ID:'different-client'},{VITE_JG_ACADEMIC_AUTH_PROVIDER:'https://foreign.example.invalid'},{VITE_JG_ACADEMIC_AUTH_APP_ORIGIN:'https://wrong.example.invalid'},{VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_secret_'+'X'.repeat(40)},{JG_STAFF_STUDENT_MUTATION_MODE:'preview'},{JG_STAFF_STUDENT_CUTOVER:'preview'},{JG_STAFF_STUDENT_LIST_MODE:'preview'},{JG_STAFF_STUDENT_READ_MODE:'preview'},{JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview'},{JG_STAFF_MASTER_CUTOVER:'preview'},{JG_COUNSELOR_WRITE_MODE:'preview'},{JG_COUNSELOR_ADMIN_MODE:'preview'},{JG_TEACHER_JOURNAL_MODE:'preview'},{JG_STAFF_REPORT_MODE:'preview'},{JG_TEACHER_ADMIN_MODE:'preview'},{JG_LEGACY_CLOSURE_MODE:'preview'},{JG_STAFF_DB_CONTRACT:'clean-m143'},{JG_OPERATOR_HEALTH_MODE:'preview'},{VERCEL_ENV:'production'}];
 for(const change of changes){const r=response();await startPreviewStaffOidc(req('/api/admin/staff-oidc/start'),r,{env:{...env,...change},rest:forbidden,limiter:forbidden,fetchImpl:forbidden});assert.equal(r.statusCode,503,JSON.stringify(change));}
 const foreignLegacy={...legacy,JG_STAFF_OIDC_ISSUER:'https://foreign.example.invalid/auth/v1',JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:'https://foreign.example.invalid/auth/v1/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:'https://foreign.example.invalid/auth/v1/oauth/token'};
 const r=response();await startPreviewStaffOidc(req('/api/admin/staff-oidc/start'),r,{env:foreignLegacy,rest:forbidden,limiter:forbidden,fetchImpl:forbidden});assert.equal(r.statusCode,503);
});
test('fixture is explicit CI-only exact loopback; cannot be selected by hosted env or request',()=>{
 const loopProvider='https://127.0.0.1:49173',loopApp='https://localhost:49174',loopIssuer=loopProvider+'/auth/v1';
 const loop={...env,JG_STAFF_OIDC_APP_ORIGIN:loopApp,JG_STAFF_OIDC_ISSUER:loopIssuer,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:loopIssuer+'/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:loopIssuer+'/oauth/token',VITE_JG_ACADEMIC_AUTH_PROVIDER:loopProvider,VITE_JG_ACADEMIC_AUTH_APP_ORIGIN:loopApp};
 assert.equal(exactStaffOidcTarget(loop),false);assert.equal(exactStaffOidcTarget(loop,'unknown'),false);
 const keys=['GITHUB_ACTIONS','GITHUB_REPOSITORY','JG_S3_TMP','VERCEL_ENV','VERCEL','VERCEL_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ACCESS_TOKEN','DATABASE_URL'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  for(const k of keys)delete process.env[k];
  process.env.GITHUB_ACTIONS='true';process.env.GITHUB_REPOSITORY='geniushomeschooling26-afk/jurnalgenius-rehearsal';process.env.JG_S3_TMP='/tmp/a4-contract';
  assert.equal(exactStaffOidcTarget(loop,'s3'),true);
  assert.equal(exactStaffOidcTarget({...loop,JG_STAFF_OIDC_TOKEN_ENDPOINT:loopIssuer+'/wrong'},'s3'),false);
  assert.equal(exactStaffOidcTarget(env,'s3'),false);
  process.env.VERCEL_ENV='preview';assert.equal(exactStaffOidcTarget(loop,'s3'),false);delete process.env.VERCEL_ENV;
  process.env.GITHUB_REPOSITORY='other/repo';assert.equal(exactStaffOidcTarget(loop,'s3'),false);
 }finally{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});
test('exact callback substitution and wrong origin rejected before exchange',async()=>{
 const r=response();await callbackPreviewStaffOidc(req('https://wrong.example.invalid/api/admin/staff-oidc/callback?code=x&state='+'X'.repeat(43)),r,{env,rest:forbidden,limiter:forbidden,fetchImpl:forbidden});assert.equal(r.statusCode,401);
 const q=response();await callbackPreviewStaffOidc(req('/api/admin/staff-oidc/callback?code=x&state='+'X'.repeat(43),{host:'wrong.example.invalid'}),q,{env,rest:forbidden,limiter:forbidden,fetchImpl:forbidden});assert.equal(q.statusCode,403);
});
test('auth-only status authenticates active academic admin and refuses legacy proof or missing mode header',async()=>{
 for(const [role,expected] of [['academic_admin',200],['academic_auditor',401],[null,401]]){
  const r=response();await bootstrapPreviewStaffLogout(req('/api/admin/staff-oidc/logout-bootstrap',{cookie}),r,{env,rest:forbidden,limiter:async()=>true,sessionStore:{resolve:async()=>role?{staffId:'47000000-0000-4000-8000-000000000001',role}:null}});assert.equal(r.statusCode,expected);
  if(expected===200)assert.deepEqual(Object.keys(r.body).sort(),['csrfToken','success']);
 }
 for(const [e,headers] of [[legacy,{cookie}],[env,{cookie,'x-jg-staff-auth-only':undefined}],[env,{cookie,'x-jg-staff-auth-only':'wrong'}]]){
  const r=response();await bootstrapPreviewStaffLogout(req('/api/admin/staff-oidc/logout-bootstrap',headers),r,{env:e,rest:forbidden,limiter:forbidden});assert.equal(r.statusCode,403);
 }
 assert.equal(authOnlyRequestMatches(req('/x'),env),true);
 assert.equal(authOnlyRequestMatches(req('/x'),legacy),false);
});
test('auth-only logout requires bound header and fresh CSRF; false revocation is not reported successful',async()=>{
 const url='/api/admin/staff-oidc/logout',request=req(url,{cookie},'POST');
 request.headers['x-jg-staff-csrf']=makeStaffLogoutCsrfToken(request,{secret:env.JG_STAFF_MASTER_CSRF_SECRET});
 const digest=staffSessionDigestFromRequest(request);
 for(const [revoked,expected] of [[false,503],[true,200]]){
  let count=0;const r=response();await logoutPreviewStaffOidc(request,r,{env,rest:forbidden,limiter:async()=>true,sessionStore:{revoke:async d=>{assert.equal(d,digest);count++;return revoked;}}});assert.equal(count,1);assert.equal(r.statusCode,expected);assert.match(r.getHeader('Set-Cookie'),/Max-Age=0/);assert.equal(r.body.success,revoked);
 }
 const missing={...request,headers:{...request.headers,'x-jg-staff-auth-only':undefined}};
 const r=response();await logoutPreviewStaffOidc(missing,r,{env,rest:forbidden,limiter:forbidden});assert.equal(r.statusCode,403);
});
test('actual student API entries deny all methods before legacy fallback in auth-only mode',async()=>{
 for(const [handler,method] of [[collection,'GET'],[collection,'POST'],[detail,'GET'],[detail,'PATCH'],[status,'PATCH'],[bootstrap,'GET']]){
  const r=response();await handler({method,headers:{}},r,{env});assert.equal(r.statusCode,503);assert.equal(r.body.error.code,'M144A4_AUTH_ONLY_STUDENT_DISABLED');
 }
 const r=response();assert.equal(denyAuthOnlyStudent(r,{}),false);
});
test('consolidated router denies admin data and legacy login in auth-only mode, not teacher/counselor routes',async()=>{
 const routes=['admin/students','admin/students/20000000-0000-4000-8000-000000000001','admin/students/20000000-0000-4000-8000-000000000001/status','admin/staff-student-bootstrap','admin/dashboard','admin/academic-session','admin/login','admin/teachers','admin/clean-reports','admin/staff-master-bootstrap'];
 for(const route of routes){const r=response();await router({method:'GET',url:'/api/'+route,query:{route},headers:{}},r,{env});assert.equal(r.statusCode,503,route);assert.match(r.body.error.code,/M144A4_AUTH_ONLY_(STUDENT|ADMIN)_DISABLED/);}
 for(const route of ['teacher/journal','teacher/journal/bootstrap','counselor/login','counselor/session','admin/staff-oidc/start','admin/staff-oidc/logout-bootstrap'])assert.equal(denyAuthOnlyAdmin(route,response(),env),false,route);
 assert.equal(denyAuthOnlyAdmin('admin/dashboard',response(),{}),false);
});
test('actual UI status/logout use only purpose-bound fresh logout proof; off or denied never succeeds',async()=>{
 const calls=[];const fetchImpl=async(path,opts)=>{calls.push([path,opts]);return {ok:true,json:async()=>path.endsWith('logout-bootstrap')?{success:true,csrfToken:'A'.repeat(43)}:{success:true,authenticated:false}};};
 assert.equal(await checkAuthOnlySession({env:ui,location,fetchImpl}),true);
 assert.equal(await logoutAuthOnlySession({env:ui,location,fetchImpl}),true);
 assert.deepEqual(calls.map(x=>x[0]),['/api/admin/staff-oidc/logout-bootstrap','/api/admin/staff-oidc/logout-bootstrap','/api/admin/staff-oidc/logout']);
 for(const [,opts] of calls){assert.equal(opts.headers['X-JG-Staff-Auth-Only'],'preview');assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');}
 assert.equal(calls[2][1].headers['X-JG-Staff-CSRF'],'A'.repeat(43));
 await assert.rejects(()=>checkAuthOnlySession({env:{},location,fetchImpl:forbidden}));
 await assert.rejects(()=>logoutAuthOnlySession({env:ui,location,fetchImpl:async()=>({ok:false,status:503})}));
 await assert.rejects(()=>checkAuthOnlySession({env:ui,location,fetchImpl:async()=>({ok:true,json:async()=>({success:true,csrfToken:'A'.repeat(43),role:'academic_admin'})})}));
});


test('M143 historical loopback fixtures are CI logout-only and cannot authorize, consent or issue sessions',async()=>{
 const keys=['GITHUB_ACTIONS','GITHUB_REPOSITORY','JG_M131_LOCAL_FIXTURE','JG_M143_LOCAL_FIXTURE','JG_M143_TEST_BASE','JG_M143_JWT_SECRET','VERCEL_ENV','VERCEL','VERCEL_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ACCESS_TOKEN','DATABASE_URL'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  for(const k of keys)delete process.env[k];
  process.env.GITHUB_ACTIONS='true';process.env.GITHUB_REPOSITORY='geniushomeschooling26-afk/jurnalgenius-rehearsal';process.env.JG_M131_LOCAL_FIXTURE='synthetic-only';process.env.JG_M143_LOCAL_FIXTURE='synthetic-only';process.env.JG_M143_TEST_BASE='http://m143-rest:3001';process.env.JG_M143_JWT_SECRET='a'.repeat(64);
  for(const [fixture,app] of [['m143h-logout','https://127.0.0.1:4177'],['m143i-logout','https://127.0.0.1:4178']]){
   const i=app+'/auth/v1',e={...legacy,JG_STAFF_OIDC_APP_ORIGIN:app,JG_STAFF_OIDC_ISSUER:i,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:i+'/oauth/authorize',JG_STAFF_OIDC_TOKEN_ENDPOINT:i+'/oauth/token'};
   assert.equal(exactStaffOidcTarget(e),false);assert.equal(exactStaffOidcTarget(e,fixture),false);assert.equal(exactStaffOidcTarget(e,fixture,'logout'),true);
   assert.equal(exactStaffOidcTarget({...e,JG_STAFF_OIDC_AUTH_ONLY_MODE:'preview'},fixture,'logout'),false);
   assert.equal(exactStaffOidcTarget({...e,JG_STAFF_OIDC_TOKEN_ENDPOINT:'https://foreign.example.invalid/token'},fixture,'logout'),false);
   const q=req('/api/admin/staff-oidc/start',{host:new URL(app).host,'x-jg-staff-auth-only':undefined});
   const denied=response();await startPreviewStaffOidc(q,denied,{env:e,fixture,rest:forbidden,limiter:forbidden,fetchImpl:forbidden});assert.equal(denied.statusCode,503);
   const callback=response();await callbackPreviewStaffOidc({...q,url:'/api/admin/staff-oidc/callback'},callback,{env:e,fixture,rest:forbidden,limiter:forbidden,fetchImpl:forbidden});assert.equal(callback.statusCode,503);
   const boot=response();await bootstrapPreviewStaffLogout({...q,url:'/api/admin/staff-oidc/logout-bootstrap',headers:{...q.headers,cookie}},boot,{env:e,fixture,rest:forbidden,limiter:async()=>true,sessionStore:{resolve:async()=>({staffId:'47000000-0000-4000-8000-000000000001',role:'academic_admin'})}});assert.equal(boot.statusCode,200);
   process.env.VERCEL_ENV='preview';assert.equal(exactStaffOidcTarget(e,fixture,'logout'),false);delete process.env.VERCEL_ENV;
  }
 }finally{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
});
