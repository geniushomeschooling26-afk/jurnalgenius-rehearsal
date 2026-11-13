// A 401 for the second academic gate must not be confused with expiry of
// the primary admin cookie. Unknown/ambiguous 401s deliberately fail closed
// through the primary-admin login instead of silently retaining access.
export function classifyProtectedUnauthorized(error) {
  if(error?.status!==401)return null;
  return error?.code==='ACADEMIC_UNAUTHORIZED'?'academic':'admin';
}
