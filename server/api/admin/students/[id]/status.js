import {denyAuthOnlyStudent} from '../../../_lib/staffOidcAuthOnlyM144A4.js';
import {executePreviewStaffStudentM127Mutation} from '../../../_lib/staffStudentMutationM127.js';
import {studentWriteBarrierAllows,denyStudentWrite} from '../../../_lib/studentWriteBarrierM136.js';
import {beginRequest} from '../../../_lib/requestContext.js';

export default async function handler(req,res,{env=process.env}={}){
  if(denyAuthOnlyStudent(res,env))return;
  beginRequest(req,res);
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'PATCH') {
    res.setHeader('Allow','PATCH');
    return res.status(405).json({success:false,message:'Method not allowed.',error:{code:'METHOD_NOT_ALLOWED'}});
  }
  if(!studentWriteBarrierAllows())return denyStudentWrite(res);
  return executePreviewStaffStudentM127Mutation(req,res);
}
