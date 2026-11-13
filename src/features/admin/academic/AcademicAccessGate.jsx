import { useCallback, useEffect, useRef, useState } from 'react';
import { parseAcademicRetryAfter, formatAcademicWait } from './academicRateLimitMessage.js';
import { classifyProtectedUnauthorized } from './academicSessionFailure.js';

async function sessionRequest(method='GET', password='') {
  const response=await fetch('/api/admin/academic-session',{
    method,credentials:'same-origin',cache:'no-store',
    ...(method==='POST' ? {
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({password}),
    }:{}),
  });
  const payload=await response.json().catch(()=>({}));
  if(!response.ok) {
    const error=new Error(payload.message||'Sesi akademik tidak dapat diperiksa.');
    error.status=response.status;
    error.code=payload.error?.code||'REQUEST_FAILED';
    if(response.status===429) error.retryAfterSeconds=parseAcademicRetryAfter(response.headers.get('Retry-After'));
    throw error;
  }
  return payload;
}

// Contains no private data before the second factor is verified by the server.
export default function AcademicAccessGate({children,onSessionExpired}) {
  const [status,setStatus]=useState('checking');
  const [sessionEpoch,setSessionEpoch]=useState(0);
  const epochRef=useRef(0);
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [blockedUntil,setBlockedUntil]=useState(0);
  const [cooldownRemaining,setCooldownRemaining]=useState(0);
  useEffect(()=>{
    if(!blockedUntil)return;
    const tick=()=>{
      const remaining=Math.max(0,Math.ceil((blockedUntil-Date.now())/1000));
      setCooldownRemaining(remaining);
      if(!remaining)setBlockedUntil(0);
    };
    tick();
    const interval=setInterval(tick,1000);
    return ()=>clearInterval(interval);
  },[blockedUntil]);
  const check=useCallback(async()=>{
    try {
      const s=await sessionRequest();
      setStatus(s.authenticated?'authenticated':'anonymous');
    } catch(e) {
      if(e.status===401){onSessionExpired?.();return;}
      setStatus('anonymous');
      setError(e.message);
    }
  },[onSessionExpired]);
  useEffect(()=>{check();},[check]);
  // An academic-only 401 closes the sensitive content but leaves the primary
  // admin session in place. Older requests from a prior login epoch are ignored.
  const protectedRequestUnauthorized=useCallback(failure=>{
    const kind=classifyProtectedUnauthorized(failure);
    if(!kind||epochRef.current!==sessionEpoch)return;
    epochRef.current+=1;
    setSessionEpoch(epochRef.current);
    if(kind==='academic'){
      setPassword('');
      setStatus('anonymous');
      setError('Sesi akademik telah berakhir. Masukkan kembali password akademik.');
    }else onSessionExpired?.();
  },[sessionEpoch,onSessionExpired]);
  // Periodically check the protected gate while it is open. This also locks
  // previously rendered private content after a sleeping tab regains focus.
  // Epoch matching prevents a late GET from an earlier login from re-locking
  // a later, newly authenticated session.
  useEffect(()=>{
    if(status!=='authenticated')return;
    let cancelled=false,running=false;
    const expectedEpoch=sessionEpoch;
    const refreshAcademicSession=async()=>{
      if(running||cancelled||epochRef.current!==expectedEpoch)return;
      running=true;
      try{
        const result=await sessionRequest();
        if(cancelled||epochRef.current!==expectedEpoch)return;
        if(result.authenticated!==true){
          epochRef.current+=1;
          setSessionEpoch(epochRef.current);
          setPassword('');
          setStatus('anonymous');
          setError('Sesi akademik telah berakhir. Masukkan kembali password akademik.');
        }
      }catch(error){
        if(cancelled||epochRef.current!==expectedEpoch)return;
        epochRef.current+=1;
        setSessionEpoch(epochRef.current);
        if(error?.status===401&&error?.code==='ADMIN_UNAUTHORIZED'){
          onSessionExpired?.();
        }else{
          setPassword('');
          setStatus('anonymous');
          setError('Akses akademik perlu diverifikasi kembali. Silakan masuk ulang.');
        }
      }finally{running=false;}
    };
    const onFocus=()=>{void refreshAcademicSession();};
    const onVisibility=()=>{
      if(document.visibilityState==='visible')void refreshAcademicSession();
    };
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onVisibility);
    const interval=setInterval(refreshAcademicSession,60_000);
    return ()=>{
      cancelled=true;
      clearInterval(interval);
      window.removeEventListener('focus',onFocus);
      document.removeEventListener('visibilitychange',onVisibility);
    };
  },[status,sessionEpoch,onSessionExpired]);
  async function login(event){
    event.preventDefault();
    if(busy||!password||blockedUntil>Date.now())return;
    setBusy(true);setError('');
    try {
      await sessionRequest('POST',password);
      epochRef.current+=1;
      setSessionEpoch(epochRef.current);
      setPassword('');
      setError('');
      setStatus('authenticated');
    } catch(e) {
      if(e.status===429){
        const seconds=e.retryAfterSeconds||60;
        setBlockedUntil(Date.now()+seconds*1000);
        setCooldownRemaining(seconds);
        setPassword('');
        setError('Terlalu banyak percobaan login akademik. Demi keamanan, permintaan baru dibatasi sementara.');
        return;
      }
      if(e.status===401&&e.code==='ADMIN_UNAUTHORIZED'){
        onSessionExpired?.();return;
      }
      setError(e.message);
    } finally {setBusy(false);}
  }
  async function leave(){
    setBusy(true);setError('');
    try {
      await sessionRequest('DELETE');
      epochRef.current+=1;
      setSessionEpoch(epochRef.current);
      setPassword('');setStatus('anonymous');
    }
    catch(e){
      if(e?.status===401&&e?.code==='ADMIN_UNAUTHORIZED')onSessionExpired?.();
      else setError('Logout akademik gagal. '+e.message);
    }
    finally {setBusy(false);}
  }
  if(status==='checking')return <div className="admin-panel" role="status">Memeriksa akses akademik...</div>;
  if(status!=='authenticated')return (
    <section className="admin-panel" style={{maxWidth:490,padding:24}}>
      <div className="admin-kicker">Ruang Admin Akademik</div>
      <h1>Verifikasi Password Akademik</h1>
      <p>Data siswa, catatan konselor, dan laporan orang tua memerlukan password terpisah dari login admin biasa.</p>
      <form onSubmit={login} style={{display:'grid',gap:12,marginTop:18}}>
        <label htmlFor="academic-password">Password akademik</label>
        <input id="academic-password" type="password" autoComplete="current-password"
          value={password} onChange={e=>setPassword(e.target.value)} disabled={busy||cooldownRemaining>0} required/>
        {error&&<p className="admin-form-error" role="alert">{error}</p>}
        {cooldownRemaining>0&&<p role="status" aria-live="polite">Coba lagi dalam {formatAcademicWait(cooldownRemaining)}. Jangan mengirim ulang password selama hitung mundur berlangsung.</p>}
        <button type="submit" className="admin-primary-btn" disabled={busy||!password||cooldownRemaining>0}>
          {busy?'Memverifikasi...':cooldownRemaining>0?'Login dibatasi sementara':'Buka Laporan Akademik'}
        </button>
      </form>
      <p style={{fontSize:13,marginTop:20}}>Jika belum dikonfigurasi, akses akan tetap terkunci. Jangan memakai password admin umum sebagai password akademik.</p>
    </section>
  );
  return <>
    <div style={{display:'flex',justifyContent:'flex-end',marginBottom:10}}>
      <button type="button" disabled={busy} onClick={leave} className="admin-secondary-btn">
        Kunci Kembali Ruang Akademik
      </button>
    </div>
    {typeof children==='function'?children(protectedRequestUnauthorized):children}
  </>;
}
