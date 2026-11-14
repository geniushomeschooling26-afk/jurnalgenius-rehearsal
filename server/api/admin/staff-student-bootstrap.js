import {denyAuthOnlyStudent} from '../_lib/staffOidcAuthOnlyM144A4.js';
import {executePreviewStaffStudentM130Bootstrap}
  from '../_lib/staffStudentBootstrapM130.js';

export default async function handler(req,res,{env=process.env}={}){
  if(denyAuthOnlyStudent(res,env))return;
  return executePreviewStaffStudentM130Bootstrap(req,res);
}
