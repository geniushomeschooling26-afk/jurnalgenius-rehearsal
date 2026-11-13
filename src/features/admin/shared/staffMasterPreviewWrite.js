// M-115: actual admin master forms may opt in at BUILD time.
// No silent fallback to legacy POST/PATCH if an opt-in request fails.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const ROUTE=/^\/api\/admin\/(teachers|subjects)(?:\/([a-f0-9-]{36})(\/status)?)?$/i;
function problem(message,code,status=503){
  const error=new Error(message);
  error.code=code;error.status=status;
  return error;
}
export function staffMasterPreviewUiRequested(env=import.meta.env){
  return typeof env?.VITE_JG_STAFF_MASTER_UI_MODE==='string'
    &&env.VITE_JG_STAFF_MASTER_UI_MODE.length>0;
}
async function parsed(response,what){
  if(!response||typeof response.ok!=='boolean'
    ||typeof response.json!=='function')
    throw problem('Respons staf tidak tersedia.','STAFF_MASTER_UI_BAD_RESPONSE');
  let data;
  try{data=await response.json();}catch{
    throw problem('Respons staf tidak valid.','STAFF_MASTER_UI_BAD_RESPONSE');
  }
  if(!response.ok||data?.success!==true){
    throw problem(data?.message||'Akses staf tidak tersedia.',
      data?.error?.code||what,response.status);
  }
  return data;
}
function buildBody(route,method,input,expectedEpoch,requestId){
  if(!input||typeof input!=='object'||Array.isArray(input))
    throw problem('Data master tidak valid.','STAFF_MASTER_UI_INVALID');
  const statusRoute=Boolean(route[3]);
  const expected=route[2]?'PATCH':'POST';
  if(method!==expected)return null;
  if(statusRoute){
    if(typeof input.isActive!=='boolean')
      throw problem('Status master tidak valid.','STAFF_MASTER_UI_INVALID',422);
    return {isActive:input.isActive,expectedEpoch,requestId};
  }
  if(typeof input.code!=='string'||typeof input.name!=='string')
    throw problem('Data master tidak lengkap.','STAFF_MASTER_UI_INVALID',422);
  return {code:input.code,name:input.name,expectedEpoch,requestId};
}
export async function writePreviewMasterIfRequested(path,method,input,{
  env=import.meta.env,
  fetchImpl=globalThis.fetch,
  newId=()=>globalThis.crypto.randomUUID(),
}={}){
  if(!staffMasterPreviewUiRequested(env))return null;
  if(env.VITE_JG_STAFF_MASTER_UI_MODE!=='preview'
    ||typeof fetchImpl!=='function'||typeof newId!=='function')
    throw problem('Mode master staf tidak tersedia.','STAFF_MASTER_UI_DISABLED');
  if(typeof path!=='string'||path.includes('?')||path.includes('#')
    ||path.includes('%'))throw problem('Rute master ditolak.','STAFF_MASTER_UI_ROUTE');
  const route=ROUTE.exec(path);
  if(!route||route[2]&&!UUID.test(route[2]))
    throw problem('Rute master ditolak.','STAFF_MASTER_UI_ROUTE');
  // Validation is intentionally strict before any network call.
  if(route[3]&&typeof input?.isActive!=='boolean')
    throw problem('Status master tidak valid.','STAFF_MASTER_UI_INVALID',422);
  if(!route[3]&&(typeof input?.code!=='string'
      ||typeof input?.name!=='string'))
    throw problem('Data master tidak valid.','STAFF_MASTER_UI_INVALID',422);
  if(method!==(route[2]?'PATCH':'POST'))
    throw problem('Method master ditolak.','STAFF_MASTER_UI_METHOD',405);
  const base={
    credentials:'same-origin',
    cache:'no-store',
    headers:{Accept:'application/json'},
  };
  // One fresh epoch and CSRF proof for EACH user-initiated write. No auto
  // retry after ambiguous network errors or CAS/duplicate conflicts.
  const boot=await parsed(await fetchImpl('/api/admin/staff-master-bootstrap',{
    ...base,method:'GET',
  }),'STAFF_MASTER_BOOTSTRAP_FAILED');
  if(!TOKEN.test(String(boot.csrfToken||''))
    ||!Number.isSafeInteger(boot.expectedEpoch)
    ||boot.expectedEpoch<0||boot.role!=='academic_admin')
    throw problem('Sesi staf belum siap.','STAFF_MASTER_BOOTSTRAP_INVALID');
  const requestId=newId();
  if(typeof requestId!=='string'||!UUID.test(requestId))
    throw problem('ID permintaan tidak tersedia.','STAFF_MASTER_REQUEST_ID');
  const body=buildBody(route,method,input,boot.expectedEpoch,requestId);
  if(!body)throw problem('Method master ditolak.','STAFF_MASTER_UI_METHOD',405);
  const saved=await parsed(await fetchImpl(path,{
    ...base,method,
    headers:{...base.headers,'Content-Type':'application/json',
      'X-JG-Staff-CSRF':boot.csrfToken,
      'X-JG-Staff-Mode':'preview'},
    body:JSON.stringify(body),
  }),'STAFF_MASTER_WRITE_FAILED');
  const kind=route[1]==='teachers'?'teacher':'subject';
  if(!saved?.[kind]||typeof saved[kind].id!=='string'
    ||!UUID.test(saved[kind].id))
    throw problem('Respons master tidak lengkap.','STAFF_MASTER_UI_BAD_RESPONSE');
  return saved;
}

// M-116: Preview master GET is individual-staff-only. No legacy read fallback
// is permitted when the UI flag is nonempty, including typo/offline modes.
export async function readPreviewMasterIfRequested(path,{
  env=import.meta.env,fetchImpl=globalThis.fetch,signal,
}={}){
  if(!staffMasterPreviewUiRequested(env))return null;
  if(env.VITE_JG_STAFF_MASTER_UI_MODE!=='preview'
    ||typeof fetchImpl!=='function')
    throw problem('Mode master staf tidak tersedia.','STAFF_MASTER_UI_DISABLED');
  if(path!=='/api/admin/teachers'&&path!=='/api/admin/subjects')
    throw problem('Rute daftar master ditolak.','STAFF_MASTER_UI_ROUTE');
  const result=await parsed(await fetchImpl(path,{
    method:'GET',credentials:'same-origin',cache:'no-store',signal,
    headers:{Accept:'application/json','X-JG-Staff-Mode':'preview'},
  }),'STAFF_MASTER_LIST_UNAVAILABLE');
  const key=path.endsWith('/teachers')?'teachers':'subjects';
  if(!Array.isArray(result[key]))
    throw problem('Data master tidak valid.','STAFF_MASTER_UI_BAD_RESPONSE');
  return result;
}
