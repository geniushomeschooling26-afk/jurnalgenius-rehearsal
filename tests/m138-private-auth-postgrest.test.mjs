// M-138 real composed PostgreSQL/PostgREST; synthetic signed IdP only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startPreviewStaffOidc,callbackPreviewStaffOidc,bootstrapPreviewStaffLogout,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {makeM138StaffSessionStore} from '../server/api/_lib/staffSessionM138.js';
import {makeM138StaffOidcAttemptStore} from '../server/api/_lib/staffOidcAttemptM138.js';
import {staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {executePreviewStaffStudentM130Bootstrap} from '../server/api/_lib/staffStudentBootstrapM130.js';
import {executePreviewStaffStudentM129List} from '../server/api/_lib/staffStudentListM129.js';
import {executePreviewStaffStudentM128Read} from '../server/api/_lib/staffStudentReadM128.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32||
 process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
 throw Error('M138_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(role){const now=Math.floor(Date.now()/1000),signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:now,exp:now+1800});
 return signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');}
const service=jwt('service_role'),browser=jwt('authenticated');
const actor='47000000-0000-4000-8000-000000000138',A='20000000-0000-4000-8000-000000000071',B='20000000-0000-4000-8000-000000000072';
const origin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app',issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1',sub='m138-scoped-admin',client='m138-synthetic-client';
const subject='oidc:'+crypto.createHash('sha256').update(issuer+'\0'+sub).digest('hex');
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'Q'.repeat(40),
 JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:origin,JG_STAFF_OIDC_ISSUER:issuer,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:issuer+'/oauth/authorize',
 JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',JG_STAFF_OIDC_CLIENT_ID:client,JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify({keys:[{...publicKey.export({format:'jwk'}),kid:'m138-key',alg:'RS256'}]}),
 JG_STAFF_MASTER_CSRF_SECRET:'M138-logout-synthetic-only-'.repeat(2),JG_STAFF_STUDENT_CSRF_SECRET:'M138-student-synthetic-only-'.repeat(2),
 JG_STAFF_STUDENT_ORIGIN:origin,JG_STAFF_STUDENT_CUTOVER:'preview',JG_STAFF_STUDENT_MUTATION_MODE:'preview',JG_STAFF_STUDENT_UI_BOOTSTRAP_MODE:'preview',
 JG_STAFF_STUDENT_LIST_MODE:'preview',JG_STAFF_STUDENT_READ_MODE:'preview'};
const calls=[];
async function transport(path,opts={},auth=service){
 const res=await fetch(base+'/'+path,{method:opts.method||'GET',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...opts.headers},...(opts.body===undefined?{}:{body:opts.body})});
 calls.push({path,status:res.status});return res;
}
const rest=(path,opts)=>transport(path,opts);
const rpc=(name,data,auth=service)=>transport('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},auth);
async function value(name,data,auth=service){const r=await rpc(name,data,auth);assert.equal(r.status,200,await r.clone().text());return r.json();}
function response(){const headers=new Map();return {statusCode:200,body:null,headersSent:false,writableEnded:false,setHeader(k,v){headers.set(k.toLowerCase(),v);},getHeader(k){return headers.get(k.toLowerCase());},status(n){this.statusCode=n;return this;},json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;},end(){this.headersSent=true;this.writableEnded=true;return this;}};}
function req(url,{method='GET',cookie='',headers={},query={}}={}){return {method,url,query,headers:{host:'jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app','sec-fetch-site':'same-origin',...(cookie?{cookie}:{}),...headers}};}
const limiter=(req,res,opts)=>enforceRateLimit(req,res,opts,{consumeRateLimitImpl:async(_req,scope,limit,windowSeconds)=>value('consume_api_rate_limit',{p_key:'m138-'+scope,p_limit:limit,p_window_seconds:windowSeconds})});
const deps={env,rest,limiter};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<100;i++){const r=await rpc('m138_lookup_staff',{p_provider_subject:subject});if(r.status===200)break;if(i===99)throw Error('M138_SCHEMA_NOT_READY');await sleep(100);}
const store=makeM138StaffSessionStore({rest});
const freshDigest=()=>crypto.randomBytes(32).toString('hex');
async function control(kind){assert.equal(await value('m138_test_set_staff',{p_kind:kind}),true);}
async function invoke(handler,request,overrides={}){const res=response();await handler(request,res,{...deps,...overrides});return res;}
function signedId(nonce,tokenSub=sub,iss=issuer){const n=Math.floor(Date.now()/1000),p=enc({typ:'JWT',alg:'RS256',kid:'m138-key'})+'.'+enc({iss,sub:tokenSub,aud:client,nonce,iat:n-1,exp:n+300});
 return p+'.'+crypto.sign('RSA-SHA256',Buffer.from(p),privateKey).toString('base64url');}
async function login({tokenSub=sub,wrongNonce=false,beforeIssue=null}={}){
 const start=await invoke(startPreviewStaffOidc,req('/api/admin/staff-oidc/start'));
 assert.equal(start.statusCode,302,JSON.stringify(start.body));const u=new URL(start.getHeader('Location'));
 const binding=start.getHeader('Set-Cookie').split(';')[0];
 const callback=req('/api/admin/staff-oidc/callback?state='+u.searchParams.get('state')+'&code=m138-code&iss='+encodeURIComponent(issuer),{cookie:binding,headers:{'sec-fetch-site':'cross-site'}});
 let exchanges=0;
 const fetchImpl=async(url,opts)=>{exchanges++;assert.equal(url,issuer+'/oauth/token');const form=new URLSearchParams(opts.body);
  assert.equal(form.get('code'),'m138-code');assert.equal(form.get('client_id'),client);
  assert.equal(crypto.createHash('sha256').update(form.get('code_verifier')).digest('base64url'),u.searchParams.get('code_challenge'));
  return new Response(JSON.stringify({token_type:'Bearer',access_token:'m138-synthetic-access',id_token:signedId(wrongNonce?'X'.repeat(43):u.searchParams.get('nonce'),tokenSub)}),{status:200,headers:{'content-type':'application/json'}});
 };
 const bridgedRest=async(path,opts)=>{if(beforeIssue&&path==='rpc/m138_issue_staff_session')await beforeIssue();return rest(path,opts);};
 const res=await invoke(callbackPreviewStaffOidc,callback,{fetchImpl,rest:bridgedRest});
 const cookie=Array.isArray(res.getHeader('Set-Cookie'))?res.getHeader('Set-Cookie')[1].split(';')[0]:null;
 return {res,cookie,callback,fetchImpl,exchanges:()=>exchanges};
}
async function bootstrap(cookie){return invoke(executePreviewStaffStudentM130Bootstrap,req('/api/admin/staff-student-bootstrap',{cookie,headers:{'x-jg-student-mode':'preview'}}));}
async function list(cookie,csrf){return invoke(executePreviewStaffStudentM129List,req('/api/admin/students?limit=20',{cookie,query:{limit:'20'},headers:{'x-jg-student-mode':'preview','x-jg-staff-csrf':csrf}}));}
async function detail(cookie,csrf,id){return invoke(executePreviewStaffStudentM128Read,req('/api/admin/students/'+id,{cookie,query:{id},headers:{'x-jg-student-mode':'preview','x-jg-staff-csrf':csrf}}));}
test('M-138 private attempts support single atomic consume, wrong binding denial, and raw/legacy API denial',async()=>{
 const attempts=makeM138StaffOidcAttemptStore({rest}),createdAt=Date.now(),record={stateDigest:freshDigest(),bindingDigest:freshDigest(),nonce:'A'.repeat(43),codeVerifier:'B'.repeat(43),issuer,clientId:client,redirectUri:origin+'/api/admin/staff-oidc/callback',createdAt,expiresAt:createdAt+300000};
 assert.equal(await attempts.createIfAbsent(record),true);assert.equal(await attempts.createIfAbsent(record),false);
 assert.equal(await attempts.consumeOnce({...record,bindingDigest:freshDigest()}),null);
 const raw=await rest('m045_oidc_attempts?select=code_verifier');assert.ok([401,403,404].includes(raw.status),String(raw.status));
 const privateTable=await transport('m045_oidc_attempts?select=code_verifier',{headers:{'Accept-Profile':'m138_auth_private'}});
 assert.ok([401,403,404,406].includes(privateTable.status),String(privateTable.status));
 for(const role of [null,browser]){const r=await rpc('m138_create_oidc_attempt',{p_record:record},role);assert.ok([401,403,404].includes(r.status),String(r.status));}
 const results=await Promise.all([attempts.consumeOnce(record),attempts.consumeOnce(record)]);
 assert.equal(results.filter(Boolean).length,1);assert.deepEqual(results.find(Boolean),record);
 const legacy=await rpc('m045_create_staff_oidc_attempt',{p_record:record});assert.ok([401,403,404].includes(legacy.status));
});
test('M-138 exact directory and restricted session lifecycle deny bad role/subject/id, preserve raw ACL and legacy revocations',async()=>{
 await control('admin');assert.deepEqual(await value('m138_lookup_staff',{p_provider_subject:subject}),{id:actor,provider_subject:subject,role:'academic_admin',active:true});
 assert.equal(await value('m138_lookup_staff',{p_provider_subject:'oidc:'+'0'.repeat(64)}),null);
 const d=freshDigest();
 for(const change of [{p_staff_id:'47000000-0000-4000-8000-000000000002'},{p_provider_subject:'oidc:'+'0'.repeat(64)},{p_expected_role:'academic_auditor'}])
  assert.equal(await value('m138_issue_staff_session',{p_session_digest:d,p_staff_id:actor,p_provider_subject:subject,p_expected_role:'academic_admin',...change}),false);
 assert.equal(await store.issue(d,actor,subject,'academic_admin'),true);assert.equal(await store.issue(d,actor,subject,'academic_admin'),false);
 assert.deepEqual(await store.resolve(d),{staffId:actor,role:'academic_admin'});
 for(const auth of [null,browser]){const r=await rpc('m138_resolve_staff_session',{p_session_digest:d},auth);assert.ok([401,403,404].includes(r.status));}
 for(const path of ['m047_staff_sessions?select=session_digest','m049_staff_student_scopes?select=staff_id']){
  const r=await rest(path);assert.ok([401,403,404].includes(r.status),String(r.status));}
 const old=await rpc('m047_issue_staff_session',{p_session_digest:freshDigest(),p_staff_id:actor});assert.ok([401,403,404].includes(old.status));
 assert.equal(await store.revoke(d),true);assert.equal(await store.revoke(d),false);assert.equal(await store.resolve(d),null);
});
test('M-138 real signed callback creates actual DB session; scoped bootstrap/list/detail and logout revoke it',async()=>{
 const logged=await login();assert.equal(logged.res.statusCode,303,JSON.stringify(logged.res.body));assert.equal(logged.res.getHeader('Location'),origin+'/staff-preview/students');
 assert.match(logged.res.getHeader('Set-Cookie')[1],/HttpOnly; Secure; SameSite=Strict/);
 const digest=staffSessionDigestFromRequest({headers:{cookie:logged.cookie}});
 assert.deepEqual(await store.resolve(digest),{staffId:actor,role:'academic_admin'});
 const boot=await bootstrap(logged.cookie);assert.equal(boot.statusCode,200,JSON.stringify(boot.body));
 const rows=await list(logged.cookie,boot.body.csrfToken);assert.equal(rows.statusCode,200,JSON.stringify(rows.body));
 assert.deepEqual(rows.body.students.map(x=>x.id),[A],JSON.stringify(rows.body));assert.equal(rows.body.hasMore,false);
 const row=await detail(logged.cookie,boot.body.csrfToken,A);assert.equal(row.statusCode,200,JSON.stringify(row.body));
 const denied=await detail(logged.cookie,boot.body.csrfToken,B);assert.equal(denied.statusCode,403,JSON.stringify(denied.body));
 const replay=await invoke(callbackPreviewStaffOidc,logged.callback,{fetchImpl:logged.fetchImpl});assert.equal(replay.statusCode,401);assert.equal(logged.exchanges(),1);
 const proof=await invoke(bootstrapPreviewStaffLogout,req('/api/admin/staff-oidc/logout-bootstrap',{cookie:logged.cookie,headers:{'x-jg-staff-auth':'preview'}}));
 assert.equal(proof.statusCode,200,JSON.stringify(proof.body));assert.notEqual(proof.body.csrfToken,boot.body.csrfToken);
 const logoutReq=csrf=>req('/api/admin/staff-oidc/logout',{method:'POST',cookie:logged.cookie,headers:{origin,'x-jg-staff-csrf':csrf}});
 assert.equal((await invoke(logoutPreviewStaffOidc,logoutReq(boot.body.csrfToken))).statusCode,403);
 assert.equal((await invoke(logoutPreviewStaffOidc,logoutReq(proof.body.csrfToken))).statusCode,200);
 assert.equal(await store.resolve(digest),null);assert.equal((await bootstrap(logged.cookie)).statusCode,401);
 assert.equal((await list(logged.cookie,boot.body.csrfToken)).statusCode,403);
});
test('M-138 unknown subject, wrong nonce and rebind between directory and issue fail without staff cookie',async()=>{
 for(const opts of [{tokenSub:'not-enrolled'},{wrongNonce:true},{beforeIssue:()=>control('rebind')}]) {
  try{const l=await login(opts);assert.equal(l.res.statusCode,401,JSON.stringify(l.res.body));assert.equal(l.cookie,null);}
  finally{await control('admin');}
 }
});
test('M-138 role/active/subject transition invalidates old sessions even when restored; fresh login remains valid',async()=>{
 for(const kind of ['auditor','inactive','rebind']){
  const d=freshDigest();assert.equal(await store.issue(d,actor,subject,'academic_admin'),true);
  await control(kind);assert.equal(await store.resolve(d),null);
  assert.equal(await value('m138_lookup_staff',{p_provider_subject:subject}),null);
  assert.equal(await store.issue(freshDigest(),actor,subject,'academic_admin'),false);
  await control('admin');assert.equal(await store.resolve(d),null);
 }
 const d=freshDigest();assert.equal(await store.issue(d,actor,subject,'academic_admin'),true);assert.deepEqual(await store.resolve(d),{staffId:actor,role:'academic_admin'});
 await store.revoke(d);
 const archives=await rest('student_report_draft_archives?select=id');assert.equal(archives.status,200);assert.equal((await archives.json()).length,13);
});
