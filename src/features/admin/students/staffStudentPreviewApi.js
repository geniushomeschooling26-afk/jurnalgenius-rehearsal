// M-130: browser-only Staff Preview student navigation adapter.
// Nothing in this module calls legacy adminStudentApi or stores a CSRF token.
// Server-side staff session, scope, category, CAS and audit remain authoritative.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CSRF=/^[A-Za-z0-9_-]{43}$/;
const CODE=/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const LEVELS=new Set(['SD','SMP','SMA']);
const CATEGORIES=new Set(['SD','SMP','SMA','Independent']);
const LIST_KEYS='category,code,expectedRevision,id,isActive,level,name';
const DETAIL_KEYS='category,code,createdAt,displayAll,id,isActive,level,name,updatedAt';
function problem(code,status=503){
  const err=new Error(
    status===409?'Data siswa sudah berubah. Muat ulang sebelum menyimpan lagi.':
    status===401||status===403?'Sesi atau izin staf tidak tersedia.':
    'Layanan siswa staf belum tersedia.');
  err.code=code;err.status=status;return err;
}
export function staffStudentUiRequested(env=import.meta.env){
  return typeof env?.VITE_JG_STAFF_STUDENT_UI_MODE==='string'
    &&env.VITE_JG_STAFF_STUDENT_UI_MODE.length>0;
}
function enabled(env,fetchImpl){
  if(!staffStudentUiRequested(env)
    ||env.VITE_JG_STAFF_STUDENT_UI_MODE!=='preview'
    ||typeof fetchImpl!=='function')
    throw problem('STAFF_STUDENT_UI_DISABLED',503);
}
function canonicalRow(row,withDetails=false){
  if(!row||typeof row!=='object'||Array.isArray(row)
    ||Object.keys(row).sort().join(',')!==
      (withDetails?DETAIL_KEYS:LIST_KEYS)
    ||typeof row.id!=='string'||!UUID.test(row.id)
    ||typeof row.code!=='string'||row.code.length>40||!CODE.test(row.code)
    ||typeof row.name!=='string'||row.name.length<2||row.name.length>100
    ||row.name!==row.name.trim().replace(/\s+/g,' ')
    ||!LEVELS.has(row.level)||!CATEGORIES.has(row.category)
    ||(row.category!=='Independent'&&row.category!==row.level)
    ||typeof row.isActive!=='boolean')return false;
  if(withDetails){
    return typeof row.displayAll==='boolean'
      &&typeof row.createdAt==='string'&&typeof row.updatedAt==='string'
      &&Number.isFinite(Date.parse(row.createdAt))
      &&Number.isFinite(Date.parse(row.updatedAt));
  }
  return Number.isSafeInteger(row.expectedRevision)
    &&row.expectedRevision>=0;
}
function options({signal,csrf,method='GET',body}={}){
  return {method,credentials:'same-origin',cache:'no-store',
    redirect:'error',signal,
    headers:{Accept:'application/json','X-JG-Student-Mode':'preview',
      ...(csrf?{'X-JG-Staff-CSRF':csrf}:{}),
      ...(body!==undefined?{'Content-Type':'application/json'}:{})},
    ...(body!==undefined?{body:JSON.stringify(body)}:{})};
}
async function parsed(response,kind){
  if(!response||typeof response.ok!=='boolean'
    ||typeof response.json!=='function')
    throw problem('STAFF_STUDENT_INVALID_REPLY');
  let value;
  try{value=await response.json();}catch{throw problem('STAFF_STUDENT_INVALID_REPLY');}
  if(!response.ok||value?.success!==true){
    const status=Number.isInteger(response.status)?response.status:503;
    // Never echo raw database details or server diagnostic text into UI.
    throw problem(status===409?'STUDENT_REVISION_CONFLICT':
      status===401?'STAFF_STUDENT_SESSION_DENIED':
      status===403?'STAFF_STUDENT_SCOPE_DENIED':
      kind,status);
  }
  return value;
}
async function bootstrap({env,fetchImpl,signal}){
  enabled(env,fetchImpl);
  const proof=await parsed(await fetchImpl(
    '/api/admin/staff-student-bootstrap',options({signal})),
    'STAFF_STUDENT_BOOTSTRAP_FAILED');
  if(!proof||typeof proof!=='object'||Array.isArray(proof)
    ||Object.keys(proof).sort().join(',')!=='csrfToken,role,success'
    ||proof.role!=='academic_admin'
    ||typeof proof.csrfToken!=='string'||!CSRF.test(proof.csrfToken))
    throw problem('STAFF_STUDENT_BOOTSTRAP_INVALID');
  return proof.csrfToken;
}
function uuid(value){
  if(typeof value!=='string'||!UUID.test(value))
    throw problem('STAFF_STUDENT_INVALID_ID',422);
  return value;
}
function revision(value){
  if(!Number.isSafeInteger(value)||value<0
    ||value===Number.MAX_SAFE_INTEGER)
    throw problem('STAFF_STUDENT_REVISION_INVALID',422);
  return value;
}
function checkEdit(value){
  if(!value||typeof value!=='object'||Array.isArray(value)
    ||Object.keys(value).sort().join(',')!=='category,code,displayAll,level,name'
    ||typeof value.name!=='string'||value.name.length<2||value.name.length>100
    ||value.name!==value.name.trim().replace(/\s+/g,' ')
    ||typeof value.code!=='string'||value.code.length>40||!CODE.test(value.code)
    ||!LEVELS.has(value.level)||!CATEGORIES.has(value.category)
    ||(value.category!=='Independent'&&value.level!==value.category)
    ||typeof value.displayAll!=='boolean')
    throw problem('STAFF_STUDENT_INVALID_INPUT',422);
  return value;
}
function stateOf(payload,id){
  if(!payload||typeof payload!=='object'||Array.isArray(payload)
    ||!canonicalRow(payload.student,true)||payload.student.id!==id)
    throw problem('STAFF_STUDENT_INVALID_REPLY');
  return payload.student;
}
function init(optionsArg){
  const {env=import.meta.env,fetchImpl=globalThis.fetch,
    signal}=optionsArg||{};
  enabled(env,fetchImpl);
  return {env,fetchImpl,signal};
}
// Each user action obtains a *fresh* atomic staff bootstrap and CSRF.
// No retries after ambiguous PATCH errors, CAS conflicts or permission denial.
export async function listPreviewStaffStudents({limit=20,cursor=null,...opts}={}){
  const ctx=init(opts);
  if(!Number.isSafeInteger(limit)||limit<1||limit>50
    ||(cursor!==null&&(typeof cursor!=='string'||!UUID.test(cursor))))
    throw problem('STAFF_STUDENT_PAGE_INVALID',422);
  const csrf=await bootstrap(ctx);
  const path='/api/admin/students?limit='+limit+
    (cursor===null?'':'&cursor='+cursor);
  const body=await parsed(await ctx.fetchImpl.call(globalThis,path,options({
    csrf,signal:ctx.signal,
  })),'STAFF_STUDENT_LIST_UNAVAILABLE');
  if(!Array.isArray(body.students)||body.students.length>limit
    ||typeof body.hasMore!=='boolean'
    ||(body.hasMore&&body.students.length!==limit)
    ||(body.hasMore&&!UUID.test(String(body.nextCursor||'')))
    ||(!body.hasMore&&body.nextCursor!==null))
    throw problem('STAFF_STUDENT_INVALID_REPLY');
  let previous=cursor;
  for(const row of body.students){
    if(!canonicalRow(row)||(previous!==null&&row.id<=previous))
      throw problem('STAFF_STUDENT_INVALID_REPLY');
    previous=row.id;
  }
  if(body.hasMore&&body.nextCursor!==previous)
    throw problem('STAFF_STUDENT_INVALID_REPLY');
  return {students:body.students.map(r=>({...r})),
    hasMore:body.hasMore,nextCursor:body.nextCursor};
}
export async function readPreviewStaffStudent(id,opts={}){
  uuid(id);const ctx=init(opts),csrf=await bootstrap(ctx);
  const body=await parsed(await ctx.fetchImpl.call(globalThis,
    '/api/admin/students/'+id,options({csrf,signal:ctx.signal})),
    'STAFF_STUDENT_READ_UNAVAILABLE');
  if(!Number.isSafeInteger(body.expectedRevision)
    ||body.expectedRevision<0)
    throw problem('STAFF_STUDENT_INVALID_REPLY');
  return {student:stateOf(body,id),expectedRevision:body.expectedRevision};
}
export async function updatePreviewStaffStudent(id,values,expectedRevision,opts={}){
  uuid(id);revision(expectedRevision);checkEdit(values);
  const ctx=init(opts),csrf=await bootstrap(ctx);
  const body=await parsed(await ctx.fetchImpl.call(globalThis,
    '/api/admin/students/'+id,options({
      method:'PATCH',csrf,signal:ctx.signal,
      body:{...values,expectedRevision},
    })),'STAFF_STUDENT_UPDATE_UNAVAILABLE');
  const student=stateOf(body,id);
  for(const key of ['name','code','level','category','displayAll']){
    if(student[key]!==values[key])
      throw problem('STAFF_STUDENT_INVALID_REPLY');
  }
  return student;
}
export async function changePreviewStaffStudentStatus(id,isActive,expectedRevision,opts={}){
  uuid(id);revision(expectedRevision);
  if(typeof isActive!=='boolean')
    throw problem('STAFF_STUDENT_INVALID_INPUT',422);
  const ctx=init(opts),csrf=await bootstrap(ctx);
  const body=await parsed(await ctx.fetchImpl.call(globalThis,
    '/api/admin/students/'+id+'/status',options({
      method:'PATCH',csrf,signal:ctx.signal,
      body:{isActive,expectedRevision},
    })),'STAFF_STUDENT_STATUS_UNAVAILABLE');
  const student=stateOf(body,id);
  if(student.isActive!==isActive)
    throw problem('STAFF_STUDENT_INVALID_REPLY');
  return student;
}
