// M-136: independent deny-first HTTP barrier; no legacy write mode.
// Only explicit server Preview config can enter existing scoped adapters.
// This is not a substitute for database transaction enforcement.
export function studentWriteBarrierAllows(env=process.env){
  return env?.JG_STAFF_STUDENT_WRITE_BARRIER==='preview'
    &&env.VERCEL_ENV==='preview'
    &&env.JG_STAFF_OIDC_MODE==='preview'
    &&env.JG_STAFF_STUDENT_CUTOVER==='preview'
    &&env.JG_STAFF_STUDENT_MUTATION_MODE==='preview';
}
export function studentWriteBarrierRequested(env=process.env){
  return typeof env?.JG_STAFF_STUDENT_WRITE_BARRIER==='string'
    &&env.JG_STAFF_STUDENT_WRITE_BARRIER.length>0;
}
export function denyStudentWrite(res){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  return res.status(503).json({success:false,
    message:'Penulisan data siswa sedang tidak tersedia.',
    error:{code:'STUDENT_WRITES_BLOCKED'}});
}
