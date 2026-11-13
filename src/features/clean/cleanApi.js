// Browser-only clean transport. Fresh bootstrap per action; never persists credentials or retries a write.
const routes={teacherAdmin:{path:'/api/admin/teacher-administration',mode:'X-JG-Teacher-Admin-Mode',csrf:'X-JG-Teacher-Admin-CSRF',flag:'VITE_JG_TEACHER_ADMIN_UI_MODE'},teacher:{path:'/api/teacher/journal',mode:'X-JG-Teacher-Mode',csrf:'X-JG-Teacher-CSRF',flag:'VITE_JG_TEACHER_JOURNAL_UI_MODE'},report:{path:'/api/admin/clean-reports',mode:'X-JG-Report-Mode',csrf:'X-JG-Report-CSRF',flag:'VITE_JG_CLEAN_REPORT_UI_MODE'}};
const MIME={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const TOKEN=/^[A-Za-z0-9_-]{43}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function cleanUiError(status=503){const e=new Error(status===409?'Data berubah atau integritas arsip tidak valid. Muat ulang sebelum melanjutkan.':status===401||status===403?'Sesi atau izin tidak tersedia. Masuk kembali atau hubungi pengelola.':status===422?'Periksa kembali isian formulir.':status===429?'Terlalu banyak permintaan. Coba lagi nanti.':'Permintaan belum dapat dipastikan. Muat ulang data; jangan mengulang penyimpanan tanpa pemeriksaan.');e.status=status;return e;}
export function createCleanClient(kind,{env=import.meta.env,fetchImpl=globalThis.fetch}={}){
 const r=routes[kind];
 function ready(){if(!r||env?.[r.flag]!=='preview'||typeof fetchImpl!=='function')throw cleanUiError();}
 async function send(path,{body,csrf,signal,accept='application/json'}={}){
  ready();const headers={Accept:accept,[r.mode]:'preview',...(csrf?{[r.csrf]:csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})};
  const response=await fetchImpl(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers,signal,...(body!==undefined?{body:JSON.stringify(body)}:{})});
  if(signal?.aborted)throw cleanUiError();if(!response?.ok)throw cleanUiError(response?.status);return response;
 }
 async function json(response){const x=await response.json();if(!obj(x)||x.success!==true)throw cleanUiError();return x;}
 async function bootstrap(signal){const x=await json(await send(r.path+'/bootstrap',{signal}));if(!TOKEN.test(x.csrfToken||'')||(kind==='teacher'&&(!UUID.test(x.teacher?.id||'')||typeof x.teacher?.name!=='string')))throw cleanUiError();return x;}
 async function call(body,signal){ready();if(!obj(body))throw cleanUiError(422);const login=kind==='teacher'&&body.action==='login';const csrf=login?undefined:(await bootstrap(signal)).csrfToken;return json(await send(r.path,{body,csrf,signal}));}
 async function download(body,signal){
  if(kind==='teacher'){
   if(!obj(body)||Object.keys(body).sort().join(',')!=='action,expectedRevision,format,journalId'||body.action!=='export'||body.format!=='csv'||!UUID.test(body.journalId||'')||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||body.expectedRevision>2147483647)throw cleanUiError(422);
   const filename='JurnalGenius-Jurnal-'+body.journalId+'-r'+body.expectedRevision+'.csv',csrf=(await bootstrap(signal)).csrfToken;
   const response=await send(r.path,{body,csrf,signal,accept:'text/csv'});
   if(response.status!==200||response.headers.get('Content-Type')?.split(';')[0]!=='text/csv'||response.headers.get('Content-Disposition')!=='attachment; filename="'+filename+'"')throw cleanUiError();
   const blob=await response.blob();
   if(signal?.aborted||blob.size<3||blob.size>6*1024*1024||!(await blob.slice(0,256).text()).startsWith('Tanggal,ID Jurnal,Revisi,ID Mata Pelajaran,Materi,Kode Siswa,Kategori,Nama Siswa,Kelas,Absensi,Nilai,Keterangan,Catatan Akademis,Catatan Sikap\r\n'))throw cleanUiError();
   if(signal?.aborted)throw cleanUiError();
   return {blob,filename};
  }
  if(kind!=='report'||body?.action!=='export'||!MIME[body.format]||!UUID.test(body.archiveId||''))throw cleanUiError(422);
  const csrf=(await bootstrap(signal)).csrfToken;const response=await send(r.path,{body,csrf,signal,accept:MIME[body.format]});
  if(response.status!==200||response.headers.get('Content-Type')?.split(';')[0]!==MIME[body.format])throw cleanUiError();
  const blob=await response.blob(),bytes=new Uint8Array(await blob.slice(0,5).arrayBuffer());
  if(signal?.aborted||blob.size<5||(body.format==='pdf'?String.fromCharCode(...bytes)!=='%PDF-':bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4))throw cleanUiError();
  return {blob,filename:'JurnalGenius-DRAF-'+body.month+'-'+body.archiveId.slice(0,8)+'.'+body.format};
 }
 return {bootstrap,call,download};
}
export function downloadCleanFile({blob,filename}){const url=URL.createObjectURL(blob),a=document.createElement('a');try{a.href=url;a.download=filename;document.body.append(a);a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}}
export function jakartaMonth(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit'}).formatToParts(new Date()).filter(x=>['year','month'].includes(x.type)).map(x=>x.value).join('-');}
