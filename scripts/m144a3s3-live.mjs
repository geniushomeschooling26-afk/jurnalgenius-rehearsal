// S3 integration harness only. No production entrypoint imports this module.
// Real provider and real PostgREST responses; TLS gateway only strips /auth/v1.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import https from 'node:https';
import http from 'node:http';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {runBrowserRehearsal} from './m144a3s3f-browser.mjs';
import {createAcademicConsentFlow,validateAcademicCallback} from '../src/features/admin/auth/supabaseAcademicConsent.js';
import {startPreviewStaffOidc,callbackPreviewStaffOidc,bootstrapPreviewStaffLogout,logoutPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {verifyStaffIdToken} from '../server/api/_lib/staffIdentityVerification.js';
import {makeM138StaffSessionStore} from '../server/api/_lib/staffSessionM138.js';
import {staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';

const E=process.env, tmp=E.JG_S3_TMP;
const provider='https://127.0.0.1:49173',issuer=provider+'/auth/v1',app='https://localhost:49174',callback=app+'/api/admin/staff-oidc/callback';
const kid='m144s3-ephemeral-rsa', enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const opaque=/^[A-Za-z0-9_-]{43}$/;
const hex=x=>crypto.createHash('sha256').update(x).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let stage='guard';
function check(ok,label){if(!ok)throw Error(label);}
function marker(label){stage=label;console.log('M144S3_STAGE '+label);}
function signJwt(key,claims){const p=enc({alg:'RS256',typ:'JWT',kid})+'.'+enc(claims);return p+'.'+crypto.sign('RSA-SHA256',Buffer.from(p),key).toString('base64url');}
function guard(){
 check(E.GITHUB_REPOSITORY==='geniushomeschooling26-afk/jurnalgenius-rehearsal'&&E.GITHUB_ACTIONS==='true'&&typeof tmp==='string'&&tmp.startsWith('/tmp/'),'CI_ONLY');
 for(const k of ['SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ACCESS_TOKEN','DATABASE_URL','PGHOST','PGPORT','PGUSER','PGDATABASE','PGPASSWORD','PGSERVICE','PGSERVICEFILE','VERCEL_ENV','VERCEL_TOKEN'])check(!E[k],'HOSTED_ENV_FORBIDDEN');
}
function prepare(){
 guard();check(/^[a-f0-9]{48}$/.test(E.JG_S3_AUTH_DB_PASSWORD||''),'DB_PASSWORD');
 const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk={...privateKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig',key_ops:['sign']};
 const key={...publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig',key_ops:['verify']};
 const now=Math.floor(Date.now()/1000);
 const admin=signJwt(privateKey,{iss:issuer,aud:'authenticated',role:'service_role',iat:now,exp:now+1800});
 const env={GOTRUE_API_HOST:'0.0.0.0',PORT:'9999',API_EXTERNAL_URL:issuer,
 GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://supabase_auth_admin:'+E.JG_S3_AUTH_DB_PASSWORD+'@m144s3-authdb:5432/postgres?sslmode=disable',
 DB_NAMESPACE:'auth',GOTRUE_DB_NAMESPACE:'auth',GOTRUE_SITE_URL:app,GOTRUE_URI_ALLOW_LIST:callback,
 GOTRUE_JWT_SECRET:crypto.randomBytes(48).toString('hex'),GOTRUE_JWT_KEYS:JSON.stringify([jwk]),GOTRUE_JWT_ISSUER:issuer,
 GOTRUE_JWT_EXP:'900',GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_ADMIN_ROLES:'service_role',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',
 GOTRUE_DISABLE_SIGNUP:'true',GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_EXTERNAL_PHONE_ENABLED:'false',GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED:'false',
 GOTRUE_MAILER_AUTOCONFIRM:'true',GOTRUE_OAUTH_SERVER_ENABLED:'true',GOTRUE_OAUTH_SERVER_ALLOW_DYNAMIC_REGISTRATION:'false',
 GOTRUE_OAUTH_SERVER_AUTHORIZATION_PATH:'/oauth/consent',GOTRUE_OAUTH_SERVER_AUTHORIZATION_TTL:'5m',GOTRUE_OAUTH_SERVER_DEFAULT_SCOPE:'openid',
 GOTRUE_LOG_LEVEL:'warn'};
 writeFileSync(join(tmp,'auth.env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n')+'\n',{mode:0o600});
 writeFileSync(join(tmp,'fixture.json'),JSON.stringify({admin,key}),{mode:0o600});
 marker('EPHEMERAL_RSA_READY');
}
const privateIp=x=>/^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})$/.test(x||'');
function response(){const headers=new Map();return {statusCode:200,body:null,headersSent:false,writableEnded:false,
 setHeader(k,v){headers.set(k.toLowerCase(),v);},getHeader(k){return headers.get(k.toLowerCase());},
 status(n){this.statusCode=n;return this;},json(v){this.body=v;this.headersSent=true;this.writableEnded=true;return this;},
 end(){this.headersSent=true;this.writableEnded=true;return this;}};}
function request(url,{method='GET',cookie='',headers={}}={}){
 return {method,url,query:{},headers:{host:new URL(app).host,'sec-fetch-site':'same-origin',...(cookie?{cookie}:{}),...headers}};
}
async function run(){
 guard();check(privateIp(E.JG_S3_AUTH_IP)&&privateIp(E.JG_S3_REST_IP)&&E.JG_S3_AUTH_IP!==E.JG_S3_REST_IP,'PRIVATE_BRIDGE');
 check(/^jg-m144s3-appdb-[a-f0-9]{12}$/.test(E.JG_S3_APP_PG||'')&&/^[a-f0-9]{64}$/.test(E.JG_S3_REST_SECRET||''),'APP_DB_GUARD');
 const fixture=JSON.parse(readFileSync(join(tmp,'fixture.json'),'utf8'));
 const rawFetch=globalThis.fetch.bind(globalThis), restOrigin='http://'+E.JG_S3_REST_IP+':3001';
 // Never follow network redirects; all application HTTP is local to this run.
 globalThis.fetch=async(input,opts={})=>{
  check(typeof input==='string','UNEXPECTED_FETCH_TYPE');
  const u=new URL(input);
  check([provider,restOrigin].includes(u.origin)&&!u.username&&!u.password&&!u.hash,'UNEXPECTED_FETCH_ORIGIN');
  return rawFetch(input,{...opts,redirect:opts.redirect==='manual'?'manual':'error',signal:opts.signal||AbortSignal.timeout(10000)});
 };
 const proxy=https.createServer({key:readFileSync(join(tmp,'tls.key')),cert:readFileSync(join(tmp,'tls.crt'))},(req,res)=>{
  if(!req.url?.startsWith('/auth/v1/')){res.writeHead(404);return res.end();}
  // Preserve actual response status, body, location and headers; no token/claim fabrication.
  const upstream=http.request({hostname:E.JG_S3_AUTH_IP,port:9999,path:req.url.slice('/auth/v1'.length),method:req.method,
   headers:{...req.headers,host:new URL(provider).host,'x-forwarded-proto':'https','x-forwarded-host':new URL(provider).host}},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
   });
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
  upstream.setTimeout(10000,()=>upstream.destroy());req.pipe(upstream);
 });
 await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(49173,'127.0.0.1',resolve);});
 try{
  async function ready(url,label){
   for(let i=0;i<90;i++){try{const r=await fetch(url);if(r.ok){await r.arrayBuffer();return;}}catch{}await sleep(1000);}
   throw Error(label);
  }
  marker('AUTH_HEALTH');
  await ready(issuer+'/health','AUTH_NOT_READY');
  await ready(restOrigin+'/','POSTGREST_NOT_READY');
  const health=await (await fetch(issuer+'/health')).json();
  check(String(health.version||'').replace(/^v/,'')==='2.197.0','AUTH_VERSION');
  marker('DISCOVERY_JWKS');
  const d=await (await fetch(issuer+'/.well-known/openid-configuration')).json();
  check(d.issuer===issuer&&d.authorization_endpoint===issuer+'/oauth/authorize'&&d.token_endpoint===issuer+'/oauth/token'&&d.jwks_uri===issuer+'/.well-known/jwks.json','DISCOVERY_ENDPOINTS');
  check(d.code_challenge_methods_supported?.includes('S256')&&d.id_token_signing_alg_values_supported?.includes('RS256')&&d.token_endpoint_auth_methods_supported?.includes('none')&&d.scopes_supported?.includes('openid')&&!d.registration_endpoint,'DISCOVERY_CAPABILITIES');
  const jwks=await (await fetch(d.jwks_uri)).json();
  check(jwks.keys?.length===1&&jwks.keys[0].kid===kid&&jwks.keys[0].kty==='RSA'&&jwks.keys[0].n===fixture.key.n&&jwks.keys[0].e===fixture.key.e&&!jwks.keys[0].d,'JWKS_PIN');
  const adminHeaders={Authorization:'Bearer '+fixture.admin,'Content-Type':'application/json'};
  async function adminPost(path,payload){
   const r=await fetch(issuer+path,{method:'POST',headers:adminHeaders,body:JSON.stringify(payload)});
   check(r.ok,'AUTH_ADMIN_HTTP_'+r.status);return r.json();
  }
  const registration={client_name:'JurnalGenius Disposable S3',client_type:'public',token_endpoint_auth_method:'none',grant_types:['authorization_code'],redirect_uris:[callback]};
  const blocked=await fetch(issuer+'/oauth/clients/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(registration)});
  check(blocked.status>=400&&blocked.status<500,'DYNAMIC_REGISTRATION_NOT_BLOCKED');
  const signup=await fetch(issuer+'/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'unapproved@example.test',password:'S3-synthetic-only-Password!42'})});
  check(signup.status>=400&&signup.status<500,'SIGNUP_NOT_BLOCKED');
  async function register(){
   const r=await adminPost('/admin/oauth/clients',registration);
   check(uid.test(r.client_id)&&r.client_type==='public'&&r.token_endpoint_auth_method==='none'&&!r.client_secret&&r.redirect_uris?.length===1&&r.redirect_uris[0]===callback&&r.grant_types?.length===1&&r.grant_types[0]==='authorization_code','CLIENT_REGISTRATION');
   return r.client_id;
  }
  async function createUser(label){
   const email=label+'@example.test',password='S3-'+crypto.randomBytes(18).toString('hex')+'!Aa';
   const user=await adminPost('/admin/users',{email,password,email_confirm:true,user_metadata:{role:'academic_admin'}});
   check(uid.test(user.id),'AUTH_USER_CREATE');return {id:user.id,email,password};
  }
  const now=Math.floor(Date.now()/1000);
  const restJwt=role=>{const p=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:now,exp:now+1800});return p+'.'+crypto.createHmac('sha256',E.JG_S3_REST_SECRET).update(p).digest('base64url');};
  const service=restJwt('service_role'),browser=restJwt('authenticated');
  const restCalls=[];
  const rest=async(path,opts={},auth=service)=>{
   check(/^rpc\/[a-z0-9_]+$/.test(path),'REST_PATH');
   restCalls.push(path);
   return fetch(restOrigin+'/'+path,{...opts,headers:{...opts.headers,Authorization:'Bearer '+auth}});
  };
  async function value(name,payload,auth=service){
   const r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},auth);
   check(r.status===200,'RPC_'+name+'_HTTP_'+r.status);return r.json();
  }
  const sql=input=>execFileSync('docker',['exec','-i',E.JG_S3_APP_PG,'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
  function enroll(user,role='academic_admin',active=true){
   check(uid.test(user.id)&&['academic_admin','academic_auditor'].includes(role)&&typeof active==='boolean','SEED_GUARD');
   const staffId=crypto.randomUUID(),subject='oidc:'+hex(issuer+'\0'+user.id);
   sql("insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values('"+staffId+"','"+subject+"','"+role+"',"+active+");");
   return {staffId,subject,role};
  }
  const limiter=(req,res,opts)=>enforceRateLimit(req,res,opts,{consumeRateLimitImpl:async(_req,scope,limit,windowSeconds)=>value('consume_api_rate_limit',{p_key:'m144s3-'+scope,p_limit:limit,p_window_seconds:windowSeconds})});
  const store=makeM138StaffSessionStore({rest});
  let tokenExchanges=0;
  function depsFor(client){
   return {env:{VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'S'.repeat(40),
    JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:app,JG_STAFF_OIDC_ISSUER:issuer,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:d.authorization_endpoint,
    JG_STAFF_OIDC_TOKEN_ENDPOINT:d.token_endpoint,JG_STAFF_OIDC_CLIENT_ID:client,JG_STAFF_OIDC_PINNED_JWKS_JSON:JSON.stringify(jwks),
    JG_STAFF_MASTER_CSRF_SECRET:'M144S3-synthetic-logout-secret-'.repeat(2)},rest,limiter,fixture:'s3'};
  }
  async function invoke(handler,req,deps){const res=response();await handler(req,res,deps);return res;}
  async function begin(client,wrongNonce=false){
   const deps=depsFor(client);
   const start=await invoke(startPreviewStaffOidc,request('/api/admin/staff-oidc/start'),deps);
   check(start.statusCode===302,'START_HTTP_'+start.statusCode);
   const u=new URL(start.getHeader('Location')),binding=start.getHeader('Set-Cookie').split(';')[0];
   check(u.origin===provider&&u.pathname==='/auth/v1/oauth/authorize'&&u.searchParams.get('client_id')===client&&u.searchParams.get('scope')==='openid'&&u.searchParams.get('code_challenge_method')==='S256'&&opaque.test(u.searchParams.get('state'))&&opaque.test(u.searchParams.get('nonce'))&&opaque.test(u.searchParams.get('code_challenge')),'START_CONTRACT');
   const expectedNonce=u.searchParams.get('nonce');
   if(wrongNonce)u.searchParams.set('nonce',crypto.randomBytes(32).toString('base64url'));
   const a=await fetch(u.href,{redirect:'manual'});
   check(a.status===302,'PROVIDER_AUTHORIZE_HTTP_'+a.status);
   const loc=new URL(a.headers.get('location'));
   check(loc.origin===app&&loc.pathname==='/oauth/consent'&&[...loc.searchParams.keys()].join(',')==='authorization_id'&&/^[A-Za-z0-9_-]{16,256}$/.test(loc.searchParams.get('authorization_id')||''),'PROVIDER_CONSENT_REDIRECT');
   return {deps,binding,u,expectedNonce,id:loc.searchParams.get('authorization_id'),client};
  }
  function sdkFlow(attempt,{observe=()=>{}}={}){
   // Inject disposable origin only into the pure S2 flow; do not relax hosted UI config/transport.
   const config={provider,origin:app,clientId:attempt.client,publishableKey:'sb_publishable_'+'S'.repeat(24),callback};
   const factory=(url,key,options)=>{
    check(url===provider,'SDK_PROVIDER');
    const sdk=createClient(url,key,{...options,global:{fetch:async(input,init={})=>{
     const u=new URL(input),method=(init.method||'GET').toUpperCase();
     const permitted=(u.pathname==='/auth/v1/token'&&u.search==='?grant_type=password'&&method==='POST')||
       (u.pathname==='/auth/v1/user'&&!u.search&&method==='GET')||
       (u.pathname==='/auth/v1/oauth/authorizations/'+attempt.id&&!u.search&&method==='GET')||
       (u.pathname==='/auth/v1/oauth/authorizations/'+attempt.id+'/consent'&&!u.search&&method==='POST');
     check(u.origin===provider&&permitted,'SDK_UNEXPECTED_ENDPOINT');
     const headers=new Headers(init.headers);headers.set('Origin',app);
     return fetch(input,{...init,headers,credentials:'omit',redirect:'error',cache:'no-store'});
    }}});
    const original=sdk.auth.oauth.getAuthorizationDetails.bind(sdk.auth.oauth);
    sdk.auth.oauth.getAuthorizationDetails=async(...args)=>{const r=await original(...args);observe(r);return r;};
    return sdk;
   };
   return createAcademicConsentFlow({config,authorizationId:attempt.id,createClient:factory});
  }
  async function approve(attempt,user){
   let detailSeen=false;
   const flow=sdkFlow(attempt,{observe:r=>{if(r?.data?.authorization_id===attempt.id)detailSeen=true;}});
   await flow.login(user.email,user.password);
   check(detailSeen,'ACTUAL_CONSENT_DETAILS');
   const r=await flow.decide('approve');
   check(typeof r.redirect==='string','APPROVAL_REDIRECT');
   const u=new URL(r.redirect);
   check(u.origin===app&&u.pathname===new URL(callback).pathname&&u.searchParams.get('state')===attempt.u.searchParams.get('state')&&!!u.searchParams.get('code'),'CALLBACK_BINDING');
   return u;
  }
  async function finish(attempt,u,{wrongVerifier=false,expectNonceMismatch=false,cookie=attempt.binding}={}){
   const observed=[];
   const fetchImpl=async(url,opts)=>{
    check(url===d.token_endpoint&&opts.redirect==='error'&&opts.method==='POST','EXCHANGE_ENDPOINT');
    tokenExchanges++;
    const form=new URLSearchParams(opts.body);
    check(form.get('client_id')===attempt.client&&form.get('redirect_uri')===callback&&form.get('code')===u.searchParams.get('code')&&crypto.createHash('sha256').update(form.get('code_verifier')).digest('base64url')===attempt.u.searchParams.get('code_challenge'),'EXCHANGE_PKCE_FORM');
    if(wrongVerifier)form.set('code_verifier',crypto.randomBytes(32).toString('base64url'));
    const r=await fetch(url,{...opts,body:form.toString()});
    observed.push(r.status);
    if(wrongVerifier){check(r.status>=400&&r.status<500,'PROVIDER_PKCE_NEGATIVE');return r;}
    check(r.status===200,'PROVIDER_EXCHANGE_HTTP_'+r.status);
    const token=await r.clone().json();
    check(typeof token.token_type==='string'&&token.token_type.toLowerCase()==='bearer'&&typeof token.id_token==='string','PROVIDER_TOKEN_SHAPE');
    const [h,c]=token.id_token.split('.').slice(0,2).map(x=>JSON.parse(Buffer.from(x,'base64url').toString('utf8')));
    check(h.alg==='RS256'&&h.kid===kid&&c.iss===issuer&&c.aud===attempt.client&&c.nonce===attempt.u.searchParams.get('nonce'),'ACTUAL_ID_TOKEN_CLAIMS');
    const proof={issuer,audience:attempt.client,jwks,nonce:attempt.expectedNonce};
    if(expectNonceMismatch){assert.throws(()=>verifyStaffIdToken(token.id_token,proof));}
    else{const verified=verifyStaffIdToken(token.id_token,proof);check(verified.providerSubject==='oidc:'+hex(issuer+'\0'+c.sub),'ACTUAL_ID_TOKEN_SIGNATURE');}
    return r;
   };
   const req=request(u.pathname+u.search,{cookie,headers:{'sec-fetch-site':'cross-site'}});
   const res=await invoke(callbackPreviewStaffOidc,req,{...attempt.deps,fetchImpl});
   return {res,req,fetchImpl,observed};
  }
  marker('PUBLIC_CLIENT_AND_SYNTHETIC_USER');
  const client=await register(),user=await createUser('academic-admin'),identity=enroll(user);
  const beforeSessions=Number(sql('select count(*) from public.m047_staff_sessions;'));
  marker('ACTUAL_SDK_CONSENT_AND_M138_CALLBACK');
  const attempt=await begin(client),u=await approve(attempt,user);
  // Wrong binding does not consume the attempt or call provider.
  const before=tokenExchanges;
  const bad=await finish(attempt,u,{cookie:'jg_staff_oidc_attempt='+crypto.randomBytes(32).toString('base64url')});
  check(bad.res.statusCode===401&&tokenExchanges===before,'WRONG_BINDING_DENIED');
  const good=await finish(attempt,u);
  check(good.res.statusCode===303&&good.observed.length===1&&good.res.getHeader('Location')===app+'/staff-preview/students','CALLBACK_SUCCESS_'+good.res.statusCode);
  const cookies=good.res.getHeader('Set-Cookie');
  check(Array.isArray(cookies)&&cookies.length===2&&/Max-Age=0/.test(cookies[0])&&/HttpOnly; Secure; SameSite=Strict/.test(cookies[1]),'SESSION_COOKIE');
  const cookie=cookies[1].split(';')[0],digest=staffSessionDigestFromRequest({headers:{cookie}});
  check(/^[a-f0-9]{64}$/.test(digest||''),'SESSION_DIGEST');
  const stored=await store.resolve(digest);
  check(stored?.staffId===identity.staffId&&stored.role==='academic_admin'&&Number(sql('select count(*) from public.m047_staff_sessions;'))===beforeSessions+1,'REAL_DB_SESSION');
  const replay=await invoke(callbackPreviewStaffOidc,good.req,{...attempt.deps,fetchImpl:good.fetchImpl});
  check(replay.statusCode===401&&tokenExchanges===before+1,'CALLBACK_REPLAY');
  const denyRpc=await rest('rpc/m138_resolve_staff_session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_session_digest:digest})},browser);
  check([401,403,404].includes(denyRpc.status),'BROWSER_RPC_DENIED');
  const boot=await invoke(bootstrapPreviewStaffLogout,request('/api/admin/staff-oidc/logout-bootstrap',{cookie,headers:{'x-jg-staff-auth':'preview'}}),attempt.deps);
  check(boot.statusCode===200&&opaque.test(boot.body?.csrfToken||''),'LOGOUT_BOOTSTRAP');
  const logout=await invoke(logoutPreviewStaffOidc,request('/api/admin/staff-oidc/logout',{method:'POST',cookie,headers:{origin:app,'x-jg-staff-csrf':boot.body.csrfToken}}),attempt.deps);
  check(logout.statusCode===200&&await store.resolve(digest)===null,'REAL_DB_REVOKE');
  marker('ACTUAL_RS256_NONCE_PKCE_SESSION_REPLAY_REVOKE_PASS');
  const settledSessions=Number(sql('select count(*) from public.m047_staff_sessions;'));
  marker('REAL_REPEAT_CONSENT_FAIL_CLOSED');
  const repeat=await begin(client);let repeatRedirect=false;
  const repeatFlow=sdkFlow(repeat,{observe:r=>{if(typeof r?.data?.redirect_url==='string'){validateAcademicCallback(r.data.redirect_url,{provider,origin:app,callback},'approve');repeatRedirect=true;}}});
  await assert.rejects(()=>repeatFlow.login(user.email,user.password),/ACADEMIC_CONSENT_REJECTED/);
  check(repeatRedirect&&Number(sql('select count(*) from public.m047_staff_sessions;'))===settledSessions,'REPEAT_CONSENT_EXPECTED_REDIRECT');
  marker('REPEAT_CONSENT_OBSERVED_BLOCKED');
  marker('REAL_PROVIDER_NEGATIVE_CASES');
  for(const kind of ['unknown','inactive','auditor','wrong-pkce','wrong-nonce']){
   const freshClient=await register(),freshUser=await createUser(kind);
   if(kind!=='unknown')enroll(freshUser,kind==='auditor'?'academic_auditor':'academic_admin',kind!=='inactive');
   const x=await begin(freshClient,kind==='wrong-nonce'),url=await approve(x,freshUser);
   const lookupBefore=restCalls.filter(p=>p==='rpc/m138_lookup_staff').length;
   const out=await finish(x,url,{wrongVerifier:kind==='wrong-pkce',expectNonceMismatch:kind==='wrong-nonce'});
   check(out.res.statusCode===401&&!Array.isArray(out.res.getHeader('Set-Cookie'))&&out.observed.length===1,'NEGATIVE_CALLBACK_'+kind);
   if(kind==='wrong-pkce'||kind==='wrong-nonce')check(restCalls.filter(p=>p==='rpc/m138_lookup_staff').length===lookupBefore,'NEGATIVE_BEFORE_DIRECTORY_'+kind);
   else check(restCalls.filter(p=>p==='rpc/m138_lookup_staff').length===lookupBefore+1,'NEGATIVE_DIRECTORY_'+kind);
   check(Number(sql('select count(*) from public.m047_staff_sessions;'))===settledSessions,'NEGATIVE_NO_SESSION_'+kind);
   console.log('M144S3_NEGATIVE_PASS '+kind);
  }
  marker('REAL_EXPLICIT_DENIAL');
  const deniedUser=await createUser('denied'),denied=await begin(await register());
  const denial=sdkFlow(denied);await denial.login(deniedUser.email,deniedUser.password);
  check((await denial.decide('deny')).denied===true,'PROVIDER_DENIAL');
  check(Number(sql('select count(*) from public.m047_staff_sessions;'))===settledSessions&&sql('select count(*) from public.students;')==='0','NO_SCHOOL_DATA_OR_EXTRA_SESSION');
  marker('S3_LEGACY_FLAG_OFF_REAL_FIRST_LOGIN_AND_NEGATIVES_PASS');
  marker('S3F_REAL_CHROMIUM');
  const browserClient=await register(),browserUser=await createUser('browser-academic-admin'),browserIdentity=enroll(browserUser);
  const browserUnknown=await createUser('browser-unknown'),browserDenied=await createUser('browser-denied');
  await runBrowserRehearsal({tmp,provider,app,client:browserClient,user:browserUser,unknown:browserUnknown,denied:browserDenied,identity:browserIdentity,deps:depsFor(browserClient),store,sql,value});
  marker('S3F_REAL_PROVIDER_BROWSER_COMPLETE');
 }finally{
  proxy.closeAllConnections();await new Promise(r=>proxy.close(r));globalThis.fetch=rawFetch;
 }
}
try{
 if(process.argv[2]==='--prepare')prepare();
 else if(process.argv.length===2)await run();
 else throw Error('INVALID_ARGUMENT');
}catch(e){
 // Never emit raw JWTs, passwords, authorization codes, provider response bodies or headers.
 const safe=typeof e?.message==='string'&&/^[A-Z0-9_-]{1,150}$/i.test(e.message)?e.message:'REDACTED_ERROR';
 console.error('M144S3_FAILURE stage='+stage+' code='+safe+' type='+String(e?.name||'Error').replace(/[^A-Za-z]/g,''));
 process.exitCode=1;
}
