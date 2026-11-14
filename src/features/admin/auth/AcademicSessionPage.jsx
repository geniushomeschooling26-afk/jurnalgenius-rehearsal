import {useEffect,useRef,useState} from 'react';
import {authOnlyUiEnabled,checkAuthOnlySession,logoutAuthOnlySession} from './academicAuthOnlyApi.js';
import {LOGIN_PATH} from './supabaseAcademicConsent.js';
export default function AcademicSessionPage({env=import.meta.env,location=window.location}){
 const enabled=authOnlyUiEnabled(env,location);
 const [status,setStatus]=useState('checking');
 const pending=useRef(null),busy=useRef(false);
 useEffect(()=>{
  if(!enabled)return;
  let current=true;
  // StrictMode must not duplicate the authenticated status request.
  if(!pending.current)pending.current=checkAuthOnlySession({env,location});
  pending.current.then(()=>{if(current)setStatus('active');},()=>{if(current)setStatus('denied');});
  return()=>{current=false;};
 },[enabled,env,location]);
 async function logout(){
  if(busy.current||status!=='active')return;
  busy.current=true;setStatus('logging-out');
  try{await logoutAuthOnlySession({env,location});setStatus('logged-out');}
  catch{setStatus('logout-failed');}
  finally{busy.current=false;}
 }
 return <main className="admin-login-page"><section className="admin-login-card">
  <h1>{enabled?'Sesi admin akademik':'Sesi admin akademik belum tersedia'}</h1>
  {!enabled?<p>Akses ini belum diaktifkan.</p>:<>
   {status==='checking'&&<p role="status">Memeriksa sesi...</p>}
   {status==='active'&&<><p role="status">Sesi admin akademik terverifikasi.</p><p>Halaman ini hanya memeriksa autentikasi. Tidak ada akses data akademik.</p><button type="button" className="admin-primary-btn" onClick={logout}>Keluar sesi</button></>}
   {status==='logging-out'&&<p role="status">Mencabut sesi...</p>}
   {status==='logged-out'&&<><p role="status">Sesi telah dicabut.</p><a href={LOGIN_PATH}>Kembali ke login</a></>}
   {status==='denied'&&<><p role="alert">Sesi tidak dapat diverifikasi.</p><a href={LOGIN_PATH}>Kembali ke login</a></>}
   {status==='logout-failed'&&<><p role="alert">Pencabutan sesi belum terkonfirmasi. Hubungi operator.</p><a href={LOGIN_PATH}>Kembali ke login</a></>}
  </>}
 </section></main>;
}
