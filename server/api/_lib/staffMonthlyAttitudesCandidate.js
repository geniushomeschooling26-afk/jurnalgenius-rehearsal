import crypto from 'node:crypto';
import {supabaseRest} from './supabase.js';
import {assertMonth,validateAttitudes} from './adminAcademicData.js';
import {academicObjectFromRequest} from './staffAcademicObjectScope.js';
import {staffSessionDigestFromRequest} from './staffIndividualSession.js';

// M-052 DORMANT candidate. No active server/API route imports this module.
// Future caller must pass the M-048 CSRF/origin/rate-limit guard FIRST;
// the database re-checks role, session and student scope within its own write.
const REQUEST_ID=/^[A-Za-z0-9._-]{8,80}$/;
export class StaffAttitudesCandidateError extends Error {
  constructor(){
    super('M052_STAFF_ATTITUDES_CANDIDATE_UNAVAILABLE');
    this.name='StaffAttitudesCandidateError';
  }
}
function deny(){throw new StaffAttitudesCandidateError();}
export async function saveScopedMonthlyAttitudesCandidate(req,{
  rest=supabaseRest,receiptSecret,
}={}){
  if(req?.method!=='PUT'||typeof req.url!=='string')deny();
  let parsed;
  try{parsed=new URL(req.url,'https://local-route.invalid');}
  catch{deny();}
  if(parsed.pathname!=='/api/admin/student-attitudes'
    ||parsed.searchParams.size!==2
    ||parsed.searchParams.getAll('studentId').length!==1
    ||parsed.searchParams.getAll('month').length!==1
    ||parsed.searchParams.get('studentId')!==req.query?.studentId
    ||parsed.searchParams.get('month')!==req.query?.month)deny();

  const scope=academicObjectFromRequest(req);
  if(!scope||scope.type!=='student'||scope.action!=='write')deny();
  let month,validated;
  try{
    month=assertMonth(req.query.month);
    validated=validateAttitudes(req.body);
  }catch{deny();}
  const digest=staffSessionDigestFromRequest(req);
  const requestId=req?.headers?.['x-jg-request-id'];
  if(!digest||typeof requestId!=='string'||!REQUEST_ID.test(requestId)
    ||typeof receiptSecret!=='string'||receiptSecret.length<32
    ||typeof rest!=='function')deny();

  // Use a distinct HMAC key, NEVER log it and NEVER send it to PostgreSQL.
  // Grade payloads have low entropy: an unsalted SHA-256 would be brute-forced.
  const payloadMac=crypto.createHmac('sha256',receiptSecret)
    .update('jurnalgenius:m052:attitudes:v1:')
    .update(JSON.stringify({
      studentId:scope.id,month,
      expectedVersion:validated.expectedVersion,grades:validated.grades,
    })).digest('hex');

  let answer;
  try{
    const response=await rest('rpc/m052_save_scoped_attitudes_candidate',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        p_session_digest:digest,p_student_id:scope.id,p_month:month+'-01',
        p_request_id:requestId,p_expected_version:validated.expectedVersion,
        p_grades:validated.grades,p_payload_mac:payloadMac,
      }),timeoutMs:10000,
    });
    if(response?.ok!==true||response.status!==200)deny();
    answer=await response.json();
  }catch{deny();}
  if(answer===null)return null;
  if(!answer||Array.isArray(answer)||typeof answer!=='object'
    ||Object.keys(answer).sort().join(',')!=='month,status,studentId,success,version'
    ||answer.success!==true||answer.studentId!==scope.id
    ||answer.month!==month||!['created','reused'].includes(answer.status)
    ||!Number.isSafeInteger(answer.version)||answer.version<1)deny();
  return Object.freeze({
    studentId:answer.studentId,month:answer.month,
    version:answer.version,status:answer.status,
  });
}
