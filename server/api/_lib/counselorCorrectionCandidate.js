import {supabaseRest} from './supabase.js';

// M-054 DORMANT candidate for counselor self-correction, not called by active
// routes until a reviewed migration/activation. The teacher ID MUST come from
// requireCounselorSession(req,res), never from the request body.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const REQUEST_ID=/^[A-Za-z0-9._-]{8,80}$/;
export class CounselorCorrectionCandidateError extends Error {
  constructor(){super('M054_COUNSELOR_CORRECTION_CANDIDATE_UNAVAILABLE');
    this.name='CounselorCorrectionCandidateError';}
}
function deny(){throw new CounselorCorrectionCandidateError();}
export async function reopenCounselorReportCandidate(
  authenticatedTeacherId,reportId,expectedVersion,requestId,
  {rest=supabaseRest}={}
){
  if(!UUID.test(String(authenticatedTeacherId||''))
    ||!UUID.test(String(reportId||''))
    ||!Number.isSafeInteger(expectedVersion)||expectedVersion<1
    ||typeof requestId!=='string'||!REQUEST_ID.test(requestId)
    ||typeof rest!=='function')deny();
  let data;
  try{
    const response=await rest('rpc/m054_reopen_submitted_counselor_candidate',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        p_actor_teacher_id:authenticatedTeacherId,p_report_id:reportId,
        p_expected_version:expectedVersion,p_request_id:requestId,
      }),timeoutMs:10000,
    });
    if(!response?.ok||response.status!==200)deny();
    data=await response.json();
  }catch{deny();}
  if(data?.success===false
    &&Object.keys(data).sort().join(',')==='code,success'
    &&['REPORT_NOT_FOUND','COUNSELOR_INACTIVE','INVALID_INPUT'].includes(data.code))
    return Object.freeze({success:false,code:data.code});
  if(!data||Array.isArray(data)||typeof data!=='object'
    ||Object.keys(data).sort().join(',')!=='reportId,status,success,version'
    ||data.success!==true||data.reportId!==reportId
    ||!['created','reused'].includes(data.status)
    ||!Number.isSafeInteger(data.version)
    ||data.version!==expectedVersion+1)deny();
  return Object.freeze({success:true,reportId:data.reportId,
    version:data.version,status:data.status});
}
