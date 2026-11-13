import crypto from 'node:crypto';
import {makeStaffSessionCsrfToken,resolveStaffSession} from './staffIndividualSession.js';

// M-048: DISABLED academic endpoint guard for a future INDIVIDUAL-staff route
// rollout. No existing route imports this file. Paths and methods must match
// the actual incoming URL; client-supplied role/operation selectors are ignored.
// IMPORTANT: endpoint guards are not object-level authorizations (BOLA).
const UUID='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
export const M048_ACADEMIC_ROUTE_POLICIES=Object.freeze([
  Object.freeze({path:/^\/api\/admin\/student-report-preview$/,methods:['GET'],
    auditorRead:true,scope:'m048-staff-preview',limit:60}),
  Object.freeze({path:/^\/api\/admin\/report-draft-archives$/,methods:['GET','POST'],
    auditorRead:true,scope:'m048-staff-archives',limit:30,maxBody:4096}),
  Object.freeze({path:new RegExp('^/api/admin/report-draft-archives/'+UUID+'/export$'),
    methods:['GET'],auditorRead:false,scope:'m048-staff-export',limit:20}),
  Object.freeze({path:new RegExp('^/api/admin/counselor-reports/'+UUID+'/review$'),
    methods:['POST'],auditorRead:false,scope:'m048-staff-counselor-review',limit:20,maxBody:8192}),
  Object.freeze({path:new RegExp('^/api/admin/student-profiles/'+UUID+'$'),
    methods:['GET','PUT'],auditorRead:false,scope:'m048-staff-profile',limit:40,maxBody:16384}),
  Object.freeze({path:/^\/api\/admin\/student-attitudes$/,methods:['GET','PUT'],
    auditorRead:false,scope:'m048-staff-attitudes',limit:40,maxBody:4096}),
]);
const CSRF=/^[A-Za-z0-9_-]{43}$/;
function safeOrigin(value){
  if(typeof value!=='string'||value.length>250)return null;
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password
      &&u.origin===value&&u.pathname==='/'&&!u.search&&!u.hash
      ?value:null;
  }catch{return null;}
}
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},message:'Akses staf akademik ditolak.',
  });
}
function headers(res){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Vary','Origin, Sec-Fetch-Site');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Referrer-Policy','no-referrer');
}
function provenance(req,expectedOrigin,unsafe){
  if(!safeOrigin(expectedOrigin))return false;
  const origin=req.headers?.origin;
  if(origin!==undefined&&origin!==expectedOrigin)return false;
  // Require explicit exact Origin for all cookie-authorized state changes.
  // Never trust Host or X-Forwarded-* as the expected origin.
  if(unsafe&&origin!==expectedOrigin)return false;
  const site=req.headers?.['sec-fetch-site'];
  if(site!==undefined&&!['same-origin','none'].includes(site))return false;
  if(unsafe&&site==='none')return false;
  // Origin-less GET navigation must have reliable browser fetch metadata.
  if(!unsafe&&origin===undefined
    &&!['same-origin','none'].includes(site))return false;
  return true;
}
function csrf(req,secret){
  const supplied=req.headers?.['x-jg-staff-csrf'];
  if(typeof supplied!=='string'||!CSRF.test(supplied))return false;
  let expected;
  try{expected=makeStaffSessionCsrfToken(req,{secret});}
  catch{return false;}
  const a=Buffer.from(supplied),b=Buffer.from(expected);
  return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
function route(req){
  if(typeof req?.url!=='string'||!req.url.startsWith('/api/admin/')
    ||req.url.length>2048)return null;
  const [rawPath]=req.url.split('?');
  // Do not normalize ambiguous or encoded separators / dot segments.
  if(rawPath.includes('%')||rawPath.includes('\\')||rawPath.includes('//')
    ||rawPath.includes('/./')||rawPath.includes('/../'))return null;
  try{
    const url=new URL(req.url,'https://route-validation.invalid');
    if(url.pathname!==rawPath)return null;
    return M048_ACADEMIC_ROUTE_POLICIES.find(p=>p.path.test(rawPath))||null;
  }catch{return null;}
}
function bodyAllowed(req,maxBytes){
  const type=req.headers?.['content-type'];
  if(typeof type!=='string'
    ||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))return false;
  if(typeof req.body!=='object'||req.body===null||Array.isArray(req.body))return false;
  const length=req.headers?.['content-length'];
  if(length!==undefined&&(!/^\d{1,10}$/.test(String(length))
    ||Number(length)>maxBytes))return false;
  try{return Buffer.byteLength(JSON.stringify(req.body))<=maxBytes;}
  catch{return false;}
}
async function limiter(req,res,fn,scope,limit){
  if(typeof fn!=='function')return false;
  try{
    const allowed=await fn(req,res,{scope,limit,windowSeconds:60});
    return allowed===true&&res.getHeader?.('X-RateLimit-Degraded')!=='1';
  }catch{return false;}
}
export async function authorizeIndividualAcademicRequest(req,res,{
  store,expectedOrigin,csrfSecret,rateLimiter,
}={}){
  headers(res);
  const policy=route(req);
  if(!policy)return fail(res,404,'STAFF_ROUTE_NOT_ALLOWLISTED'),null;
  if(!policy.methods.includes(req.method)){
    res.setHeader('Allow',policy.methods.join(', '));
    fail(res,405,'STAFF_METHOD_NOT_ALLOWED');return null;
  }
  const unsafe=req.method!=='GET';
  if(!provenance(req,expectedOrigin,unsafe)){
    fail(res,403,'STAFF_ORIGIN_OR_FETCH_METADATA_INVALID');return null;
  }
  if(unsafe&&!csrf(req,csrfSecret)){
    fail(res,403,'STAFF_CSRF_INVALID');return null;
  }
  if(unsafe&&!bodyAllowed(req,policy.maxBody)){
    fail(res,415,'STAFF_JSON_BODY_INVALID');return null;
  }
  let principal;
  try{principal=await resolveStaffSession(req,{store,requiredRole:null});}
  catch{fail(res,503,'STAFF_SESSION_STORE_UNAVAILABLE');return null;}
  if(!principal){fail(res,401,'STAFF_UNAUTHENTICATED');return null;}
  if(principal.role!=='academic_admin'&&!(req.method==='GET'
    &&principal.role==='academic_auditor'&&policy.auditorRead)){
    fail(res,403,'STAFF_ROLE_FORBIDDEN');return null;
  }
  if(!await limiter(req,res,rateLimiter,policy.scope+':'+req.method,policy.limit)){
    // An existing rate-limit middleware may have already sent HTTP 429.
    if(!res.headersSent&&!res.writableEnded)
      fail(res,503,'STAFF_RATE_LIMIT_UNAVAILABLE');
    return null;
  }
  // Caller must enforce resource/student-level access IN the DB transaction,
  // and must make audit durable before any academic mutation is committed.
  return Object.freeze({staffId:principal.staffId,role:principal.role});
}

// Future same-origin bootstrap may call this AFTER route protection is wired,
// solely for active academic_admin accounts. No HTTP route is exposed in M-048.
// The result must never be logged or returned to other origins.
export async function mintAcademicStaffCsrfToken(req,res,{
  store,expectedOrigin,csrfSecret,rateLimiter,
}={}){
  if(!res||typeof res.setHeader!=='function'
    ||typeof res.getHeader!=='function')return null;
  headers(res);
  if(!provenance(req,expectedOrigin,false)||req.method!=='GET')return null;
  let principal;
  try{principal=await resolveStaffSession(req,{store,requiredRole:'academic_admin'});}
  catch{return null;}
  if(!principal||!await limiter(req,res,rateLimiter,'m048-staff-csrf-bootstrap',30))return null;
  try{return makeStaffSessionCsrfToken(req,{secret:csrfSecret});}
  catch{return null;}
}
