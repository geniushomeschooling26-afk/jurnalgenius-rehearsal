import crypto from 'node:crypto';
import {resolveStaffSession,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest} from './staffIndividualSession.js';
import {validateTeacherWrite} from './adminTeachers.js';
import {validateSubjectWrite} from './adminSubjects.js';

// M-112: NOT mounted, disabled by default. Injection is allowed ONLY in
// isolated tests. Caller-supplied identities/digests never reach the DB.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGEST=/^[a-f0-9]{64}$/;
const REQUEST=/^[A-Za-z0-9._-]{8,80}$/;
const CSRF=/^[A-Za-z0-9_-]{43}$/;
const DAY=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const CLOSED=Object.freeze({
  STAFF_MASTER_DENIED:403,VERSION_CONFLICT:409,
  MASTER_DUPLICATE:409,INVALID_INPUT:422,
});
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},message:'Perubahan master belum dapat diproses.',
  });
}
function target(req){
  if(typeof req?.url!=='string'||req.url.length>256
    ||req.url.includes('?')||req.url.includes('#')
    ||req.url.includes('%')||req.url.includes('\\'))return null;
  const match=/^\/api\/admin\/(teachers|subjects)(?:\/([a-f0-9-]{36})(\/status)?)?$/i.exec(req.url);
  if(!match)return null;
  if(match[2]&&!UUID.test(match[2]))return null;
  const resource=match[1]==='teachers'?'teacher':'subject';
  const operation=match[3]?'status':match[2]?'update':'create';
  return {resource,operation,id:match[2]?.toLowerCase()||null,
    method:operation==='create'?'POST':'PATCH'};
}
function originValid(req,expected){
  if(typeof expected!=='string'||expected.length>250)return false;
  try{
    const u=new URL(expected);
    if(u.protocol!=='https:'||u.origin!==expected||u.username||u.password
      ||u.pathname!=='/'||u.search||u.hash)return false;
  }catch{return false;}
  return req.headers?.origin===expected
    &&req.headers?.['sec-fetch-site']==='same-origin';
}
function csrfValid(req,secret){
  const supplied=req.headers?.['x-jg-staff-csrf'];
  if(typeof supplied!=='string'||!CSRF.test(supplied))return false;
  try{
    const actual=makeStaffSessionCsrfToken(req,{secret});
    const a=Buffer.from(supplied),b=Buffer.from(actual);
    return a.length===b.length&&crypto.timingSafeEqual(a,b);
  }catch{return false;}
}
function inputValid(req,operation){
  const type=req.headers?.['content-type'];
  if(typeof type!=='string'||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))return false;
  const body=req.body;
  if(!body||typeof body!=='object'||Array.isArray(body))return false;
  const length=req.headers?.['content-length'];
  if(length!==undefined&&(!/^\d{1,10}$/.test(String(length))
    ||Number(length)>8192))return false;
  try{if(Buffer.byteLength(JSON.stringify(body))>8192)return false;}
  catch{return false;}
  const keys=Object.keys(body).sort().join(',');
  const expected=operation==='status'
    ?'expectedEpoch,isActive,requestId'
    :'code,expectedEpoch,name,requestId';
  return keys===expected
    &&Number.isSafeInteger(body.expectedEpoch)&&body.expectedEpoch>=0
    &&typeof body.requestId==='string'&&REQUEST.test(body.requestId)
    &&(operation!=='status'||typeof body.isActive==='boolean')
    &&(operation==='status'||(
      typeof body.name==='string'&&typeof body.code==='string'));
}
function validReply(result,principal,{resource,operation,id},expectedEpoch){
  return !!result&&typeof result==='object'&&!Array.isArray(result)
    &&result.success===true
    &&result.resource===resource&&result.operation===operation
    &&UUID.test(String(result.masterId||''))
    &&(!id||result.masterId.toLowerCase()===id)
    &&UUID.test(String(result.actorId||''))
    &&result.actorId.toLowerCase()===principal.staffId.toLowerCase()
    &&Number.isSafeInteger(result.masterEpoch)
    &&result.masterEpoch===expectedEpoch+1
    &&Array.isArray(result.affectedStudents)
    &&result.affectedStudents.every(x=>typeof x==='string'&&UUID.test(x))
    &&Array.isArray(result.affectedMonths)
    &&result.affectedMonths.every(x=>typeof x==='string'&&DAY.test(x));
}
// M-113 optional adapter used exclusively by disposable integration tests.
// The DB must RETURN the row that was written INSIDE its one transaction.
// A second client-side GET would not provide the same atomicity guarantee.
function canonicalMasterRecord(result,payload){
  const row=result?.masterRecord;
  if(!row||typeof row!=='object'||Array.isArray(row)
    ||Object.keys(row).sort().join(',')!==
      'code,createdAt,id,isActive,name,updatedAt'
    ||typeof row.id!=='string'||!UUID.test(row.id)
    ||row.id.toLowerCase()!==result.masterId.toLowerCase()
    ||typeof row.code!=='string'||row.code.length>60
    ||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.code)
    ||typeof row.name!=='string'
    ||row.name.length<(result.resource==='teacher'?3:2)
    ||row.name.length>(result.resource==='teacher'?80:100)
    ||row.name!==row.name.trim()
    ||typeof row.isActive!=='boolean'
    ||typeof row.createdAt!=='string'||typeof row.updatedAt!=='string'
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.createdAt)
    ||!/^\d{4}-\d{2}-\d{2}T/.test(row.updatedAt)
    ||!Number.isFinite(Date.parse(row.createdAt))
    ||!Number.isFinite(Date.parse(row.updatedAt))
    ||(payload.code!==null&&row.code!==payload.code)
    ||(payload.name!==null&&row.name!==payload.name)
    ||(payload.active!==null&&row.isActive!==payload.active))
    return null;
  return Object.freeze({
    id:row.id,code:row.code,name:row.name,isActive:row.isActive,
    createdAt:row.createdAt,updatedAt:row.updatedAt,
  });
}

export async function executeDormantStaffMasterMutation(req,res,{
  enabled=false,store,expectedOrigin,csrfSecret,rateLimiter,
  transactionalMaster,responseShape='minimal',
}={}){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('Vary','Origin, Sec-Fetch-Site');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(enabled!==true)return fail(res,503,'STAFF_MASTER_BRIDGE_DISABLED');
  if(!['minimal','record'].includes(responseShape))
    return fail(res,503,'STAFF_MASTER_RESPONSE_MODE_UNAVAILABLE');
  if(typeof transactionalMaster!=='function'
    ||typeof store?.resolve!=='function'
    ||typeof rateLimiter!=='function')
    return fail(res,503,'STAFF_MASTER_DEPENDENCY_UNAVAILABLE');
  const route=target(req);
  if(!route)return fail(res,404,'STAFF_MASTER_ROUTE_DENIED');
  if(req.method!==route.method)return fail(res,405,'STAFF_MASTER_METHOD_DENIED');
  if(!originValid(req,expectedOrigin))
    return fail(res,403,'STAFF_MASTER_ORIGIN_DENIED');
  if(!csrfValid(req,csrfSecret))
    return fail(res,403,'STAFF_MASTER_CSRF_DENIED');
  if(!inputValid(req,route.operation))
    return fail(res,422,'STAFF_MASTER_BODY_DENIED');
  let principal;
  try{principal=await resolveStaffSession(req,{store,requiredRole:null});}
  catch{return fail(res,503,'STAFF_MASTER_STAFF_UNAVAILABLE');}
  if(!principal)return fail(res,401,'STAFF_MASTER_SESSION_DENIED');
  if(principal.role!=='academic_admin')
    return fail(res,403,'STAFF_MASTER_ROLE_DENIED');
  try{
    const ok=await rateLimiter(req,res,{scope:
      'm112-staff-master:'+route.resource+':'+route.operation,
      limit:30,windowSeconds:60,failClosed:true});
    if(ok!==true||res.getHeader?.('X-RateLimit-Degraded')==='1'){
      if(res.headersSent||res.writableEnded)return;
      return fail(res,503,'STAFF_MASTER_RATE_UNAVAILABLE');
    }
  }catch{return fail(res,503,'STAFF_MASTER_RATE_UNAVAILABLE');}
  const digest=staffSessionDigestFromRequest(req);
  if(typeof digest!=='string'||!DIGEST.test(digest))
    return fail(res,401,'STAFF_MASTER_SESSION_DENIED');

  const body=req.body;
  let value=null;
  if(route.operation!=='status'){
    try{value=(route.resource==='teacher'
      ?validateTeacherWrite(body):validateSubjectWrite(body));}
    catch{return fail(res,422,'STAFF_MASTER_VALUE_INVALID');}
  }
  // No separate GET duplicate preflight. DB must atomically check casefold
  // uniqueness, session role/epoch, global grant, master epoch and actor audit.
  const payload=Object.freeze({
    sessionDigest:digest,resource:route.resource,operation:route.operation,
    masterId:route.id,code:value?.code||null,name:value?.name||null,
    active:route.operation==='status'?body.isActive:null,
    expectedEpoch:body.expectedEpoch,requestId:body.requestId,
  });
  let result;
  const startedAt=Date.now();
  try{result=await transactionalMaster(payload);}
  catch{return fail(res,503,'STAFF_MASTER_TRANSACTION_UNAVAILABLE');}
  if(result?.success===false){
    const status=typeof result.code==='string'&&Object.hasOwn(CLOSED,result.code)
      ?CLOSED[result.code]:503;
    return fail(res,status,status===503
      ?'STAFF_MASTER_TRANSACTION_UNAVAILABLE':result.code);
  }
  if(!validReply(result,principal,route,body.expectedEpoch))
    return fail(res,503,'STAFF_MASTER_REPLY_INVALID');
  if(responseShape==='record'){
    const record=canonicalMasterRecord(result,payload);
    if(!record)return fail(res,503,'STAFF_MASTER_RECORD_INVALID');
    return res.status(route.operation==='create'?201:200).json({
      success:true,source:'supabase',
      [route.resource]:record,databaseDurationMs:Date.now()-startedAt,
    });
  }
  return res.status(route.operation==='create'?201:200).json({
    success:true,master:{
      id:result.masterId,resource:route.resource,
      operation:route.operation,epoch:result.masterEpoch,
    },
  });
}
