import {executeCounselorWriterM140} from '../_lib/counselorWriterM140.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');
 if(req.method==='POST')return executeCounselorWriterM140(req,res);
 return res.status(410).json({success:false,error:{code:'COUNSELOR_LEGACY_RETIRED'}});
}
