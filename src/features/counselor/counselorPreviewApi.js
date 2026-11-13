// No browser storage: credentials, bearer and CSRF are never persisted.
export function createCounselorPreviewApi(fetchImpl=globalThis.fetch){
 async function call(path,{body,method='GET',csrf}={}){
  const response=await fetchImpl.call(globalThis,path,{method,credentials:'same-origin',cache:'no-store',redirect:'error',
   headers:{'x-jg-counselor-mode':'preview',...(body===undefined?{}:{'Content-Type':'application/json'}),...(csrf?{'x-jg-counselor-csrf':csrf}:{})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await response.json();
  if(!response.ok||data?.success!==true){const e=Error(response.status===409?'Laporan sudah berubah. Muat ulang sebelum melanjutkan.':'Permintaan gagal. Periksa sesi atau muat ulang.');e.status=response.status;throw e;}
  return data;
 }
 async function bootstrap(){const b=await call('/api/counselor/bootstrap');if(!/^[A-Za-z0-9_-]{43}$/.test(b.csrfToken))throw Error('Sesi tidak valid.');return b.csrfToken;}
 async function protectedCall(path,body,method='POST'){return call(path,{body,method,csrf:await bootstrap()});}
 return {
  login:(login,password)=>call('/api/counselor/login',{method:'POST',body:{login,password}}),
  bootstrap,
  read:(month,studentId=null,cursor=null)=>protectedCall('/api/counselor/scoped-read',{month,studentId,cursor}),
  save:(row,behaviorDescription,followUpPlan)=>row.report
   ?protectedCall('/api/counselor/reports/'+row.report.id,{expectedVersion:row.report.version,behaviorDescription,followUpPlan},'PATCH')
   :protectedCall('/api/counselor/reports',{studentId:row.studentId,month:row.month,behaviorDescription,followUpPlan}),
  submit:row=>protectedCall('/api/counselor/reports/'+row.report.id+'/submit',{expectedVersion:row.report.version}),
  logout:()=>protectedCall('/api/counselor/logout',{}),
 };
}
