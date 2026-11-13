import {authorizeIndividualAcademicRequest} from './staffAcademicEndpointGuard.js';
import {staffSessionDigestFromRequest} from './staffIndividualSession.js';

// M-098: DORMANT composition bridge. NO active route imports this module.
// It is intentionally disabled by default and requires explicit test injection.
// No Supabase RPC is implemented, imported or activated here.
// The future reviewed DB function MUST derive source/metadata/hash, re-check
// live staff identity and exact student scope, and INSERT archive + actor audit
// in ONE transaction under a least-privilege owner. A mock proves NONE of that.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH=/^\d{4}-(0[1-9]|1[0-2])$/;
const REQUEST_ID=/^[A-Za-z0-9._-]{8,80}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const HASH=/^[a-f0-9]{64}$/;
const EXACT_BODY='month,requestId,studentId';
const CLOSED_CODES=Object.freeze({
  STAFF_SCOPE_DENIED:403,
  SOURCE_CHANGED:409,
  COUNSELOR_CHANGED:409,
  INVALID_INPUT:422,
});
function fail(res,status,code){
  return res.status(status).json({
    success:false,error:{code},message:'Arsip staf belum dapat diproses.',
  });
}
function validReply(result,{studentId,month,staffId}){
  if(!result||typeof result!=='object'||Array.isArray(result)
    ||result.success!==true
    ||!['created','reused'].includes(result.status)
    ||!UUID.test(String(result.id||''))
    ||result.studentId!==studentId
    ||result.reportMonth!==month+'-01'
    ||!HASH.test(String(result.snapshotHash||''))
    ||!UUID.test(String(result.actorId||''))
    ||result.actorId.toLowerCase()!==staffId.toLowerCase()
    ||!UUID.test(String(result.auditId||''))
    ||result.reportType!=='internal_preview'
    ||result.finalized!==false
    ||result.issuable!==false)return false;
  return true;
}

// This API is intentionally NEVER mounted. Never turn on through an env flag.
// `transactionalArchive` must be replaced by a separately reviewed,
// DB-atomic implementation before any approved activation. Do not send a
// client snapshot, role, staffId, audit result or supplied digest to the DB.
export async function executeDormantStaffArchivePost(req,res,{
  enabled=false,store,expectedOrigin,csrfSecret,rateLimiter,
  transactionalArchive,
}={}){
  res.setHeader('Cache-Control','no-store, private');
  if(enabled!==true)return fail(res,503,'STAFF_ARCHIVE_BRIDGE_DISABLED');
  if(typeof transactionalArchive!=='function')
    return fail(res,503,'STAFF_ARCHIVE_TRANSACTION_UNAVAILABLE');
  if(req?.method!=='POST')return fail(res,405,'STAFF_ARCHIVE_METHOD_DENIED');

  // M-048 validates route, exact origin, secure cookie-backed staff session,
  // CSRF, JSON request, role and fail-closed rate limiting.
  const principal=await authorizeIndividualAcademicRequest(req,res,{
    store,expectedOrigin,csrfSecret,rateLimiter,
  });
  if(!principal)return;
  if(principal.role!=='academic_admin')
    return fail(res,403,'STAFF_ARCHIVE_ROLE_DENIED');

  const body=req.body;
  if(!body||typeof body!=='object'||Array.isArray(body)
    ||Object.keys(body).sort().join(',')!==EXACT_BODY
    ||typeof body.studentId!=='string'||!UUID.test(body.studentId)
    ||typeof body.month!=='string'||!MONTH.test(body.month)
    ||typeof body.requestId!=='string'||!REQUEST_ID.test(body.requestId))
    return fail(res,422,'STAFF_ARCHIVE_BODY_INVALID');

  const digest=staffSessionDigestFromRequest(req);
  if(!DIGEST.test(String(digest||'')))
    return fail(res,401,'STAFF_ARCHIVE_COOKIE_INVALID');

  // CRITICAL: no separate authorize(object) preflight is sufficient.
  // The actual database write must re-check session, role, auth_epoch and
  // target-student permission WHILE holding its locks, and append audit
  // in the same transaction. The bridge never trusts request.body identity.
  let result;
  try{
    result=await transactionalArchive(Object.freeze({
      sessionDigest:digest,
      studentId:body.studentId.toLowerCase(),
      reportMonth:body.month+'-01',
      requestId:body.requestId,
    }));
  }catch{
    return fail(res,503,'STAFF_ARCHIVE_TRANSACTION_UNAVAILABLE');
  }
  if(result?.success===false){
    const status=typeof result.code==='string' && Object.hasOwn(CLOSED_CODES,result.code)
      ?CLOSED_CODES[result.code]:null;
    return status
      ?fail(res,status,result.code)
      :fail(res,503,'STAFF_ARCHIVE_TRANSACTION_UNAVAILABLE');
  }
  if(!validReply(result,{
    studentId:body.studentId.toLowerCase(),month:body.month,
    staffId:principal.staffId,
  }))return fail(res,503,'STAFF_ARCHIVE_REPLY_INVALID');

  return res.status(result.status==='created'?201:200).json({
    success:true,
    archive:{
      id:result.id,studentId:result.studentId,month:body.month,
      status:'draft',hash:result.snapshotHash,
      reused:result.status==='reused',
    },
  });
}
