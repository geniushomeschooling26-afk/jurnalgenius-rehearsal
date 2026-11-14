// M-117: explicit, disabled-by-default Preview OIDC HTTP integration.
// Only server-side code consumes OIDC state, code, JWKS and staff identities.
// The M-138 private database RPCs are NOT deployed to staging/Production.
import crypto from 'node:crypto';
import {AUTH_ONLY_LANDING,authOnlyRequested,authOnlyRequestMatches,exactStaffOidcTarget} from './staffOidcAuthOnlyM144A4.js';
import {
  startStaffOidcAuthorization,consumeStaffOidcCallback,
  clearStaffOidcAttemptCookie,STAFF_OIDC_ATTEMPT_COOKIE,
} from './staffOidcAuthorizationFlow.js';
import {bindProviderAuthorization,verifyConsentBinding,parseConsentBindingCookie,clearConsentBindingCookie,CONSENT_BINDING_PATH} from './staffOidcConsentBinding.js';
import {makeM138StaffOidcAttemptStore} from './staffOidcAttemptM138.js';
import {exchangeAndResolveStaffOidc} from './staffOidcTokenExchange.js';
import {
  issueVerifiedStaffSession,revokeStaffSession,
  clearStaffSessionCookie,makeStaffLogoutCsrfToken,resolveStaffSession,
} from './staffIndividualSession.js';
import {makeM138StaffSessionStore} from './staffSessionM138.js';
import {supabaseRest} from './supabase.js';
import {enforceRateLimit} from './rateLimit.js';

const PREVIEW_SUPABASE='https://jbalmcdlclnipljkurpe.supabase.co';
const START='/api/admin/staff-oidc/start';
const CALLBACK='/api/admin/staff-oidc/callback';
const LOGOUT='/api/admin/staff-oidc/logout';
const LOGOUT_BOOTSTRAP='/api/admin/staff-oidc/logout-bootstrap';
const STAFF_LANDING='/staff-preview/students';
const OPAQUE=/^[A-Za-z0-9_-]{43}$/;
const SUBJECT=/^oidc:[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function no(res,status,code){
  return res.status(status).json({
    success:false,error:{code},
    message:'Login staf individual belum dapat diproses.',
  });
}
function headers(res){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Pragma','no-cache');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Vary','Cookie, Origin, Sec-Fetch-Site');
}
function origin(raw){
  try{
    if(typeof raw!=='string')return null;
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.origin!==raw
      ||u.username||u.password||u.search||u.hash
      ||u.pathname!=='/')return null;
    return u;
  }catch{return null;}
}
function exactConfig(env,fixture=null,purpose='authorization'){
  if(env?.JG_STAFF_OIDC_MODE!=='preview'||env.VERCEL_ENV!=='preview'
    ||env.SUPABASE_URL!==PREVIEW_SUPABASE
    ||!exactStaffOidcTarget(env,fixture,purpose)
    ||typeof env.SUPABASE_SECRET_KEY!=='string'
    ||!((env.SUPABASE_SECRET_KEY.startsWith('sb_secret_')
        &&env.SUPABASE_SECRET_KEY.length>=30)
      ||env.SUPABASE_SECRET_KEY.startsWith('eyJ'))
    ||typeof env.JG_STAFF_MASTER_CSRF_SECRET!=='string'
    ||env.JG_STAFF_MASTER_CSRF_SECRET.length<32
    ||!origin(env.JG_STAFF_OIDC_APP_ORIGIN)
    // When both Preview features are explicitly on, require one browser origin.
    ||(env.JG_STAFF_MASTER_CUTOVER==='preview'
      &&env.JG_STAFF_MASTER_ORIGIN!==env.JG_STAFF_OIDC_APP_ORIGIN)
    ||typeof env.JG_STAFF_OIDC_ISSUER!=='string'
    ||typeof env.JG_STAFF_OIDC_CLIENT_ID!=='string'
    ||typeof env.JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT!=='string'
    ||typeof env.JG_STAFF_OIDC_TOKEN_ENDPOINT!=='string'
    ||typeof env.JG_STAFF_OIDC_PINNED_JWKS_JSON!=='string'
    ||env.JG_STAFF_OIDC_PINNED_JWKS_JSON.length>32768)
    return null;
  try{
    const app=origin(env.JG_STAFF_OIDC_APP_ORIGIN);
    const issuer=new URL(env.JG_STAFF_OIDC_ISSUER);
    const authorization=new URL(env.JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT);
    const token=new URL(env.JG_STAFF_OIDC_TOKEN_ENDPOINT);
    const jwks=JSON.parse(env.JG_STAFF_OIDC_PINNED_JWKS_JSON);
    if(issuer.protocol!=='https:'||issuer.username||issuer.password
      ||issuer.search||issuer.hash||(issuer.href!==env.JG_STAFF_OIDC_ISSUER
        &&issuer.origin!==env.JG_STAFF_OIDC_ISSUER)
      ||authorization.protocol!=='https:'
      ||authorization.origin!==issuer.origin
      ||authorization.username||authorization.password
      ||authorization.search||authorization.hash
      ||authorization.pathname==='/'
      ||authorization.href!==env.JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT
      ||token.protocol!=='https:'||token.origin!==issuer.origin
      ||token.username||token.password||token.search||token.hash
      ||token.pathname==='/'
      ||token.href!==env.JG_STAFF_OIDC_TOKEN_ENDPOINT
      ||!jwks||!Array.isArray(jwks.keys)
      ||jwks.keys.length===0||jwks.keys.length>20
      ||typeof env.JG_STAFF_OIDC_CLIENT_ID!=='string'
      ||!/^[A-Za-z0-9._:-]{8,128}$/.test(env.JG_STAFF_OIDC_CLIENT_ID))
      return null;
    return {
      appOrigin:app.origin,
      tokenEndpoint:env.JG_STAFF_OIDC_TOKEN_ENDPOINT,
      jwks,
      config:{
        issuer:env.JG_STAFF_OIDC_ISSUER,
        authorizationEndpoint:env.JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT,
        redirectUri:app.origin+CALLBACK,
        clientId:env.JG_STAFF_OIDC_CLIENT_ID,
      },
    };
  }catch{return null;}
}
function reqHostMatches(req,expected){
  try{
    const u=new URL(expected);
    return req?.headers?.host===u.host
      &&(req.headers.origin===undefined
        ||req.headers.origin===expected);
  }catch{return false;}
}
function sameOrigin(req,expected){
  return reqHostMatches(req,expected)
    &&req.headers?.['sec-fetch-site']==='same-origin';
}
function tokenCookie(req){
  const raw=req?.headers?.cookie;
  if(typeof raw!=='string'||raw.length>4096)return null;
  const hits=raw.split(';').map(x=>x.trim())
    .filter(x=>x.startsWith(STAFF_OIDC_ATTEMPT_COOKIE+'='));
  if(hits.length!==1)return null;
  const token=hits[0].slice(STAFF_OIDC_ATTEMPT_COOKIE.length+1);
  return OPAQUE.test(token)?token:null;
}
function callbackParams(req,config){
  if(typeof req?.url!=='string'||req.url.length>4096
    ||req.url.includes('#'))return null;
  try{
    const u=new URL(req.url,config.appOrigin);
    if(u.origin!==config.appOrigin||u.pathname!==CALLBACK)return null;
    const keys=[...u.searchParams.keys()];
    if(keys.length<2||keys.length>3||new Set(keys).size!==keys.length
      ||keys.some(k=>!['code','state','iss'].includes(k)))return null;
    const code=u.searchParams.get('code'),state=u.searchParams.get('state');
    if(!code||code.length>2048||!state||!OPAQUE.test(state))return null;
    const iss=u.searchParams.get('iss');
    if(iss!==null&&iss!==config.config.issuer)return null;
    return {...(iss===null?{}:{iss}),code,state};
  }catch{return null;}
}
function redirect(res,status,url,cookies){
  if(cookies)res.setHeader('Set-Cookie',cookies);
  res.setHeader('Location',url);
  return res.status(status).end();
}
async function rate(req,res,limiter,scope){
  const allowed=await limiter(req,res,{
    scope,limit:10,windowSeconds:60,failClosed:true,
  });
  return allowed===true
    &&res.getHeader?.('X-RateLimit-Degraded')!=='1';
}
// Test-only progress callback is injected by Node tests; never obtained
// from HTTP requests. It receives fixed labels, never credentials or subjects.
function reportStage(observer,label){
  if(typeof observer!=='function')return;
  try{observer(label);}catch{/* diagnostic must never affect auth */}
}
async function lookup(subject,rest,observer=null){
  if(typeof subject!=='string'||!SUBJECT.test(subject)){
    reportStage(observer,'directory-subject-invalid');
    return null;
  }
  const resp=await rest('rpc/m138_lookup_staff',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_provider_subject:subject}),
    timeoutMs:5000,
  });
  if(resp?.status!==200||resp.ok!==true
    ||typeof resp.json!=='function'){
    reportStage(observer,'directory-response-unavailable');
    throw Error('OIDC_STAFF_DIRECTORY_UNAVAILABLE');
  }
  const value=await resp.json();
  if(value===null){
    reportStage(observer,'directory-no-staff');
    return null;
  }
  const valid=Boolean(value&&typeof value==='object'&&!Array.isArray(value)
    &&Object.keys(value).sort().join(',')==='active,id,provider_subject,role'
    &&UUID.test(String(value.id||''))
    &&value.provider_subject===subject
    &&value.active===true&&value.role==='academic_admin');
  reportStage(observer,valid?'directory-valid':'directory-invalid');
  return valid?value:null;
}
export async function startPreviewStaffOidc(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
  attemptStore=null,nowMs=Date.now(),fetchImpl=globalThis.fetch,fixture=null,
}={}){
  headers(res);
  const trusted=exactConfig(env,fixture);
  if(!trusted||typeof rest!=='function'||typeof limiter!=='function')
    return no(res,503,'STAFF_OIDC_DISABLED');
  if(req?.method!=='GET'||req?.url!==START)
    return no(res,req?.method!=='GET'?405:404,'STAFF_OIDC_START_DENIED');
  if(!sameOrigin(req,trusted.appOrigin))
    return no(res,403,'STAFF_OIDC_START_ORIGIN');
  try{
    if(!await rate(req,res,limiter,'m117-staff-oidc-start'))
      return res.headersSent||res.writableEnded?undefined:
        no(res,503,'STAFF_OIDC_LIMIT_UNAVAILABLE');
    const store=attemptStore||makeM138StaffOidcAttemptStore({rest});
    const result=await startStaffOidcAuthorization({
      config:trusted.config,store,nowMs,
    });
    if(env.JG_STAFF_OIDC_REPEAT_CONSENT_MODE==='preview'){
      const browserBinding=result.setCookie.split(';')[0].slice(STAFF_OIDC_ATTEMPT_COOKIE.length+1);
      const bound=await bindProviderAuthorization({authorizationUrl:result.authorizationUrl,browserBinding,config:trusted.config,secret:env.JG_STAFF_MASTER_CSRF_SECRET,nowMs,fetchImpl});
      return redirect(res,302,bound.redirect,[result.setCookie,bound.setCookie]);
    }
    return redirect(res,302,result.authorizationUrl,result.setCookie);
  }catch{return no(res,503,'STAFF_OIDC_START_UNAVAILABLE');}
}
export async function callbackPreviewStaffOidc(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
  attemptStore=null,sessionStore=null,fetchImpl=globalThis.fetch,
  nowMs=Date.now(),testStageObserver=null,fixture=null,
}={}){
  headers(res);
  // Clear only temporary OIDC attempt cookie on all callback failures.
  const repeat=env?.JG_STAFF_OIDC_REPEAT_CONSENT_MODE==='preview';
  const cleared=repeat?[clearStaffOidcAttemptCookie(),clearConsentBindingCookie()]:clearStaffOidcAttemptCookie();
  res.setHeader('Set-Cookie',cleared);
  const trusted=exactConfig(env,fixture);
  if(!trusted||typeof rest!=='function'||typeof limiter!=='function'
    ||typeof fetchImpl!=='function')
    return no(res,503,'STAFF_OIDC_DISABLED');
  if(req?.method!=='GET')
    return no(res,405,'STAFF_OIDC_CALLBACK_METHOD');
  if(!reqHostMatches(req,trusted.appOrigin))
    return no(res,403,'STAFF_OIDC_CALLBACK_HOST');
  const params=callbackParams(req,trusted),binding=tokenCookie(req);
  if(!params||!binding)
    return no(res,401,'STAFF_OIDC_CALLBACK_INVALID');
  try{
    if(!await rate(req,res,limiter,'m117-staff-oidc-callback'))
      return res.headersSent||res.writableEnded?undefined:
        no(res,503,'STAFF_OIDC_LIMIT_UNAVAILABLE');
    if(repeat)verifyConsentBinding({ticket:parseConsentBindingCookie(req.headers.cookie),browserBinding:binding,config:trusted.config,secret:env.JG_STAFF_MASTER_CSRF_SECRET,nowMs,state:params.state});
    const store=attemptStore||makeM138StaffOidcAttemptStore({rest});
    const consumed=await consumeStaffOidcCallback({
      config:trusted.config,store,callback:params,
      browserBinding:binding,nowMs,
    });
    const verified=await exchangeAndResolveStaffOidc({
      consumed,tokenEndpoint:trusted.tokenEndpoint,
      jwks:trusted.jwks,
      lookupStaff:subject=>lookup(subject,rest,testStageObserver),
      requiredRole:'academic_admin',fetchImpl,nowMs,
    });
    reportStage(testStageObserver,'exchange-verified');
    const issued=await issueVerifiedStaffSession(verified,{
      store:sessionStore||makeM138StaffSessionStore({rest}),
    });
    reportStage(testStageObserver,'session-issued');
    return redirect(res,303,trusted.appOrigin+(authOnlyRequested(env)?AUTH_ONLY_LANDING:STAFF_LANDING),
      [clearStaffOidcAttemptCookie(),...(repeat?[clearConsentBindingCookie()]:[]),issued.setCookie]);
  }catch{return no(res,401,'STAFF_OIDC_CALLBACK_REJECTED');}
}
// S3F: read only the server-authenticated state for this exact authorization_id.
// No attempt consumption, session creation, provider token or role returned.
export async function readPreviewConsentBinding(req,res,{
  env=process.env,limiter=enforceRateLimit,nowMs=Date.now(),fixture=null,
}={}){
  headers(res);
  const trusted=exactConfig(env,fixture);
  if(!trusted||env.JG_STAFF_OIDC_REPEAT_CONSENT_MODE!=='preview'||typeof limiter!=='function')return no(res,503,'STAFF_OIDC_CONSENT_DISABLED');
  const id=req?.headers?.['x-jg-authorization-id'];
  if(req?.method!=='GET'||req.url!==CONSENT_BINDING_PATH||Object.keys(req.query||{}).length||
     !sameOrigin(req,trusted.appOrigin)||req.headers['sec-fetch-mode']==='navigate'||
     req.headers['x-jg-staff-auth']!=='preview'||typeof id!=='string'||!/^[A-Za-z0-9_-]{16,256}$/.test(id))return no(res,403,'STAFF_OIDC_CONSENT_DENIED');
  try{
    if(!await rate(req,res,limiter,'m144s3f-consent-binding'))return res.headersSent||res.writableEnded?undefined:no(res,503,'STAFF_OIDC_LIMIT_UNAVAILABLE');
    const proof=verifyConsentBinding({ticket:parseConsentBindingCookie(req.headers.cookie),browserBinding:tokenCookie(req),config:trusted.config,secret:env.JG_STAFF_MASTER_CSRF_SECRET,nowMs,authorizationId:id});
    return res.status(200).json({success:true,...proof});
  }catch{return no(res,401,'STAFF_OIDC_CONSENT_REJECTED');}
}
// M-133: logout-only proof, no master or student scope is granted.
export async function bootstrapPreviewStaffLogout(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
  sessionStore=null,fixture=null,
}={}){
  headers(res);
  const trusted=exactConfig(env,fixture,'logout');
  if(!trusted||typeof rest!=='function'||typeof limiter!=='function')
    return no(res,503,'STAFF_OIDC_DISABLED');
  if(req?.method!=='GET'||req?.url!==LOGOUT_BOOTSTRAP
    ||Object.keys(req.query||{}).length!==0
    ||(req.body!==undefined&&req.body!==null)
    ||req.headers?.['content-type']!==undefined
    ||(req.headers?.['content-length']!==undefined&&req.headers['content-length']!=='0'))
    return no(res,403,'STAFF_OIDC_LOGOUT_BOOTSTRAP_ROUTE');
  if(!sameOrigin(req,trusted.appOrigin)
    ||!authOnlyRequestMatches(req,env)
    ||req.headers?.['sec-fetch-mode']==='navigate'
    ||req.headers?.['x-jg-staff-auth']!=='preview')
    return no(res,403,'STAFF_OIDC_LOGOUT_ORIGIN');
  try{
    if(!await rate(req,res,limiter,'m133-staff-logout-bootstrap'))
      return res.headersSent||res.writableEnded?undefined:
        no(res,503,'STAFF_OIDC_LIMIT_UNAVAILABLE');
    const staff=await resolveStaffSession(req,{
      store:sessionStore||makeM138StaffSessionStore({rest}),requiredRole:authOnlyRequested(env)?'academic_admin':null,
    });
    if(!staff)return no(res,401,'STAFF_OIDC_LOGOUT_SESSION');
    const csrfToken=makeStaffLogoutCsrfToken(req,{secret:env.JG_STAFF_MASTER_CSRF_SECRET});
    return res.status(200).json({success:true,csrfToken});
  }catch{return no(res,503,'STAFF_OIDC_LOGOUT_BOOTSTRAP_UNAVAILABLE');}
}

export async function logoutPreviewStaffOidc(req,res,{
  env=process.env,rest=supabaseRest,limiter=enforceRateLimit,
  sessionStore=null,fixture=null,
}={}){
  headers(res);
  const trusted=exactConfig(env,fixture,'logout');
  if(!trusted||typeof rest!=='function'||typeof limiter!=='function')
    return no(res,503,'STAFF_OIDC_DISABLED');
  if(req?.method!=='POST'||req?.url!==LOGOUT)
    return no(res,req?.method!=='POST'?405:404,'STAFF_OIDC_LOGOUT_ROUTE');
  if(!sameOrigin(req,trusted.appOrigin)||!authOnlyRequestMatches(req,env))
    return no(res,403,'STAFF_OIDC_LOGOUT_ORIGIN');
  const supplied=req.headers?.['x-jg-staff-csrf'];
  let expected;
  try{expected=makeStaffLogoutCsrfToken(req,{
    secret:env.JG_STAFF_MASTER_CSRF_SECRET,
  });}catch{return no(res,401,'STAFF_OIDC_LOGOUT_SESSION');}
  if(typeof supplied!=='string'||!OPAQUE.test(supplied)
    ||!crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))
    return no(res,403,'STAFF_OIDC_LOGOUT_CSRF');
  try{
    if(!await rate(req,res,limiter,'m117-staff-oidc-logout'))
      return res.headersSent||res.writableEnded?undefined:
        no(res,503,'STAFF_OIDC_LIMIT_UNAVAILABLE');
    const value=await revokeStaffSession(req,{
      store:sessionStore||makeM138StaffSessionStore({rest}),
    });
    res.setHeader('Set-Cookie',value.clearCookie);
    if(authOnlyRequested(env)&&value.revoked!==true)return no(res,503,'STAFF_OIDC_LOGOUT_REVOKE_FAILED');
    return res.status(200).json({success:true,authenticated:false});
  }catch{
    // Browser cookie removed, but DB revocation is NOT claimed successful.
    res.setHeader('Set-Cookie',clearStaffSessionCookie());
    return no(res,503,'STAFF_OIDC_LOGOUT_REVOKE_FAILED');
  }
}
