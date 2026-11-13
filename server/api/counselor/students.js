// M-141 retires unscoped legacy counselor access. No cookie fallback.
export default function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');
 return res.status(410).json({success:false,error:{code:'COUNSELOR_LEGACY_RETIRED'}});
}
