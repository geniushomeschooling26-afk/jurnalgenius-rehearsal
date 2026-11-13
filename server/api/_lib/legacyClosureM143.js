// M-143E3A: any clean-family request/configuration closes residual legacy access.
export function cleanLegacyClosureRequested(env=process.env){
 return ['JG_STAFF_DB_CONTRACT','JG_TEACHER_JOURNAL_MODE','JG_STAFF_REPORT_MODE','JG_TEACHER_ADMIN_MODE','JG_LEGACY_CLOSURE_MODE'].some(k=>Boolean(env?.[k]));
}
export function blockLegacyM143(req,res,env=process.env){
 if(!cleanLegacyClosureRequested(env))return false;
 res.setHeader('Cache-Control','no-store, private');
 res.status(503).json({success:false,error:{code:'LEGACY_CLEAN_ROUTE_BLOCKED'},message:'Jalur lama tidak tersedia dalam kontrak clean. Gunakan akses individual yang sesuai.'});return true;
}
