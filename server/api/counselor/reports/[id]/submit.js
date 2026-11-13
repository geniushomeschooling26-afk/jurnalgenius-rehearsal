import {executeCounselorWriterM140} from '../../../_lib/counselorWriterM140.js';
import {beginRequest} from '../../../_lib/requestContext.js';
export default async function handler(req,res){
  beginRequest(req,res);res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'){
    res.setHeader('Allow','POST');return res.status(405).json({success:false,error:{code:'METHOD_NOT_ALLOWED'}});
  }
  return executeCounselorWriterM140(req,res);
}
