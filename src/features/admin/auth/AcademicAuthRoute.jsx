import { lazy, Suspense } from 'react';
import { academicConsentConfig, parseAcademicAuthorization, CONSENT_PATH, LOGIN_PATH, START_PATH } from './supabaseAcademicConsent.js';
const ConsentPage=lazy(()=>import('./AcademicConsentPage.jsx'));
function Locked(){return <main className="admin-login-page"><section className="admin-login-card"><h1>Login admin akademik belum tersedia</h1><p>Gunakan portal yang disetujui sekolah.</p></section></main>;}
export default function AcademicAuthRoute(){
  const location=window.location;
  const config=academicConsentConfig(import.meta.env,location.origin);
  if(!config)return <Locked/>;
  if(location.pathname===LOGIN_PATH){
    if(location.search||location.hash)return <Locked/>;
    return <main className="admin-login-page"><section className="admin-login-card"><h1>Admin Akademik JurnalGenius</h1><p>Akses individual admin akademik. Guru dan konselor menggunakan portal masing-masing.</p><a className="admin-primary-btn" href={START_PATH}>Mulai login admin akademik</a></section></main>;
  }
  if(location.pathname!==CONSENT_PATH)return <Locked/>;
  try{parseAcademicAuthorization(location,config);}catch{return <Locked/>;}
  return <Suspense fallback={<p role="status">Memuat login admin akademik...</p>}><ConsentPage/></Suspense>;
}
