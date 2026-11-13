import {supabaseRest} from './supabase.js';
import {validateProfile} from './adminAcademicData.js';
import {academicObjectFromRequest} from './staffAcademicObjectScope.js';
import {staffSessionDigestFromRequest} from './staffIndividualSession.js';

// M-051 DORMANT candidate: exact existing profile form -> single scoped,
// audited DB transaction. No active route imports this module.
// Its caller MUST first pass M-048's CSRF/origin/role/rate-limit gate.
const REQUEST_ID=/^[A-Za-z0-9._-]{8,80}$/;
export class StaffProfileCandidateError extends Error {
  constructor(){
    super('M051_STAFF_PROFILE_CANDIDATE_UNAVAILABLE');
    this.name='StaffProfileCandidateError';
  }
}
function deny(){throw new StaffProfileCandidateError();}
export async function saveScopedAcademicProfileCandidate(req,{rest=supabaseRest}={}){
  const scope=academicObjectFromRequest(req);
  if(req?.method!=='PUT'||!scope||scope.type!=='student'
    ||scope.action!=='write'||!/^\/api\/admin\/student-profiles\/[0-9a-f-]{36}$/i
      .test(req.url.split('?')[0]))deny();
  const digest=staffSessionDigestFromRequest(req);
  const requestId=req?.headers?.['x-jg-request-id'];
  if(!digest||typeof requestId!=='string'||!REQUEST_ID.test(requestId)
    ||typeof rest!=='function')deny();
  // Reuse exactly the same input validation/field limits as current
  // adminAcademicData.js. It is NOT permission to mutate on its own.
  let validated;
  try{validated=validateProfile(req.body);}
  catch{deny();}
  let data;
  try{
    const response=await rest('rpc/m051_save_scoped_profile_candidate',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        p_session_digest:digest,p_student_id:scope.id,p_request_id:requestId,
        p_expected_version:validated.expectedVersion,p_data:validated.data,
      }),
      timeoutMs:10000,
    });
    if(response?.ok!==true||response.status!==200)deny();
    data=await response.json();
  }catch{deny();}
  if(data===null)return null;
  if(!data||Array.isArray(data)||typeof data!=='object'
    ||Object.keys(data).sort().join(',')!=='status,studentId,success,version'
    ||data.success!==true||data.studentId!==scope.id
    ||!['created','reused'].includes(data.status)
    ||!Number.isSafeInteger(data.version)||data.version<1)deny();
  return Object.freeze({studentId:data.studentId,version:data.version,status:data.status});
}
