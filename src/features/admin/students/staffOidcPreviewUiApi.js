// M-133: standalone Preview login/logout only; no legacy session or tokens in storage.
export const STAFF_LOGIN_PATH='/api/admin/staff-oidc/start';
export function staffOidcUiEnabled(env=import.meta.env){
  return env?.VITE_JG_STAFF_STUDENT_UI_MODE==='preview'
    &&env?.VITE_JG_STAFF_OIDC_UI_MODE==='preview';
}
function fail(status=503){
  const error=new Error('STAFF_LOGOUT_NOT_CONFIRMED');error.status=status;return error;
}
async function json(response){
  if(!response?.ok)throw fail(response?.status);
  let value;
  try{value=await response.json();}catch{throw fail();}
  if(!value||value.success!==true)throw fail();
  return value;
}
export async function logoutStaffPreview({env=import.meta.env,fetchImpl=globalThis.fetch}={}){
  if(!staffOidcUiEnabled(env)||typeof fetchImpl!=='function')throw fail();
  const options={credentials:'same-origin',cache:'no-store',redirect:'error'};
  const headers={Accept:'application/json','X-JG-Staff-Auth':'preview'};
  const proof=await json(await fetchImpl.call(globalThis,
    '/api/admin/staff-oidc/logout-bootstrap',{...options,method:'GET',headers}));
  if(Object.keys(proof).sort().join(',')!=='csrfToken,success'
    ||typeof proof.csrfToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(proof.csrfToken))
    throw fail();
  const result=await json(await fetchImpl.call(globalThis,
    '/api/admin/staff-oidc/logout',{...options,method:'POST',
      headers:{...headers,'X-JG-Staff-CSRF':proof.csrfToken}}));
  if(Object.keys(result).sort().join(',')!=='authenticated,success'
    ||result.authenticated!==false)throw fail();
  return true;
}
