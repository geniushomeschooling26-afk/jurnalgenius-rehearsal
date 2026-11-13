// No storage, no direct Supabase. Source-validated CSRF before each operation.
const path='/api/admin/counselor-administration';
export function createCounselorAdminApi(fetchImpl=globalThis.fetch){
 const headers={'X-JG-Counselor-Admin-Mode':'preview',Accept:'application/json'};
 async function request(url,options){
  const r=await fetchImpl.call(globalThis,url,{credentials:'same-origin',cache:'no-store',redirect:'error',...options});
  let data;try{data=await r.json();}catch{}
  if(!r.ok||data?.success!==true){const e=Error('Permintaan gagal. Muat ulang sebelum mencoba kembali.');e.status=r.status;throw e;}return data;
 }
 async function bootstrap(){const data=await request(path+'/bootstrap',{method:'GET',headers});if(!/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken||''))throw Error('CSRF tidak tersedia.');return data.csrfToken;}
 async function call(body){const csrf=await bootstrap();return request(path,{method:'POST',headers:{...headers,'Content-Type':'application/json','X-JG-Counselor-Admin-CSRF':csrf},body:JSON.stringify(body)});}
 return {bootstrap,call};
}
