import {denyAuthOnlyStudent} from '../../_lib/staffOidcAuthOnlyM144A4.js';
import {staffStudentPreviewCutoverRequested,executePreviewStaffStudentMutation}
  from '../../_lib/staffStudentPreviewCutover.js';
import {staffStudentMutationCandidateRequested,executePreviewStaffStudentM127Mutation}
  from '../../_lib/staffStudentMutationM127.js';
import {staffStudentReadCandidateRequested,executePreviewStaffStudentM128Read}
  from '../../_lib/staffStudentReadM128.js';
import {staffStudentListCandidateRequested}
  from '../../_lib/staffStudentListM129.js';
import {studentWriteBarrierAllows,studentWriteBarrierRequested,denyStudentWrite}
  from '../../_lib/studentWriteBarrierM136.js';
import {beginRequest} from '../../_lib/requestContext.js';

function methodDenied(res){
  res.setHeader('Allow','PATCH');
  return res.status(405).json({success:false,message:'Method not allowed.',error:{code:'METHOD_NOT_ALLOWED'}});
}
export default async function handler(req,res,{env=process.env}={}){
  if(denyAuthOnlyStudent(res,env))return;
  beginRequest(req,res);
  res.setHeader('Cache-Control','no-store');
  if (req.method === 'GET' && (studentWriteBarrierRequested() ||
    staffStudentPreviewCutoverRequested() ||
    staffStudentMutationCandidateRequested() ||
    staffStudentReadCandidateRequested() ||
    staffStudentListCandidateRequested() ||
    req.headers?.['x-jg-student-mode']!==undefined)) {
    if(staffStudentReadCandidateRequested())return executePreviewStaffStudentM128Read(req,res);
    return executePreviewStaffStudentMutation(req,res);
  }
  if (req.method !== 'PATCH') return methodDenied(res);
  if(!studentWriteBarrierAllows())return denyStudentWrite(res);
  return executePreviewStaffStudentM127Mutation(req,res);
}
