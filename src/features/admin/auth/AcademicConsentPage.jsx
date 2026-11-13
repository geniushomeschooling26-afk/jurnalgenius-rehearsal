import { useRef, useState } from 'react';
import { createAcademicAuthClient } from './academicAuthSdk.js';
import { academicConsentConfig, parseAcademicAuthorization, createAcademicConsentFlow, START_PATH } from './supabaseAcademicConsent.js';

// S2B: only mounted by the exact, default-OFF academic auth route.
export default function AcademicConsentPage({createClient=createAcademicAuthClient, env=import.meta.env, location=window.location}){
  const [flow,setFlow]=useState(null);
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [stage,setStage]=useState('login');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const config=academicConsentConfig(env,location.origin);
  let id=null;
  try{id=parseAcademicAuthorization(location,config);}catch{}
  if(!config||!id||typeof createClient!=='function')return <main className="admin-login-page"><section className="admin-login-card"><h1>Login admin akademik belum tersedia</h1><p>Mulai dari portal admin akademik yang disetujui.</p></section></main>;
  async function login(event){
    event.preventDefault();
    if(lock.current||stage!=='login')return;
    lock.current=true;setBusy(true);
    const secret=password;setPassword('');
    try{
      const next=createAcademicConsentFlow({config,authorizationId:id,createClient});
      const result=await next.login(email,secret);setEmail('');
      if(result.redirect){setStage('closed');location.replace(result.redirect);}
      else{setFlow(next);setStage('consent');}
    }catch{setEmail('');setStage('failed');}
    finally{lock.current=false;setBusy(false);}
  }
  async function decide(choice){
    if(lock.current||stage!=='consent'||!flow)return;
    lock.current=true;setBusy(true);
    try{
      const result=await flow.decide(choice);setFlow(null);
      if(result.redirect){setStage('closed');location.replace(result.redirect);}
      else setStage('denied');
    }catch{setFlow(null);setStage('failed');}
    finally{lock.current=false;setBusy(false);}
  }
  return <main className="admin-login-page"><section className="admin-login-card">
    <h1>Admin Akademik JurnalGenius</h1>
    {stage==='login'&&<form className="admin-login-form" onSubmit={login}>
      <p>Gunakan akun admin akademik yang telah diberikan sekolah. Guru dan konselor tidak menggunakan halaman ini.</p>
      <label htmlFor="academic-email">Email admin akademik</label>
      <input id="academic-email" type="email" autoComplete="username" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/>
      <label htmlFor="academic-password">Password</label>
      <input id="academic-password" type="password" autoComplete="current-password" maxLength={1024} required value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/>
      <button className="admin-primary-btn" type="submit" disabled={busy||!email||!password}>{busy?'Memeriksa...':'Masuk'}</button>
    </form>}
    {stage==='consent'&&<><h2>Izinkan autentikasi?</h2><p>JurnalGenius meminta verifikasi identitas (openid). Hak akses tetap ditentukan oleh direktori staf JurnalGenius.</p>
      <button type="button" className="admin-primary-btn" disabled={busy} onClick={()=>decide('approve')}>Izinkan</button>
      <button type="button" disabled={busy} onClick={()=>decide('deny')}>Tolak</button></>}
    {['failed','denied'].includes(stage)&&<><p role="alert">{stage==='denied'?'Permintaan ditolak.':'Login tidak dapat diproses. Mulai kembali dari portal.'}</p><a href={START_PATH}>Mulai login baru</a></>}
    {stage==='closed'&&<p role="status">Menyelesaikan login...</p>}
  </section></main>;
}
