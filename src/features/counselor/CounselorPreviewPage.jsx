import React,{useState,useEffect,useRef} from 'react';
import {createCounselorPreviewApi} from './counselorPreviewApi.js';
import './counselorPreview.css';
const api=createCounselorPreviewApi();
const enabled=import.meta.env.VITE_JG_COUNSELOR_UI_MODE==='preview';
export default function CounselorPreviewPage(){
 const [authenticated,setAuthenticated]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [login,setLogin]=useState(''),[password,setPassword]=useState(''),[month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const [rows,setRows]=useState([]),[cursor,setCursor]=useState(null),[selected,setSelected]=useState(null),[description,setDescription]=useState(''),[plan,setPlan]=useState(''),[uncertain,setUncertain]=useState(false);
 const sequence=useRef(0);
 function clear(){setRows([]);setCursor(null);setSelected(null);setDescription('');setPlan('');}
 useEffect(()=>{if(!enabled)return;let alive=true;api.bootstrap().then(()=>{if(alive)setAuthenticated(true);}).catch(()=>{});return()=>{alive=false;sequence.current++;};},[]);
 async function run(work){
  const current=++sequence.current;setBusy(true);setMessage('');
  try{await work(()=>current===sequence.current);}catch(e){
   if(current!==sequence.current)return;
   if(e.status===401||e.status===403){clear();setAuthenticated(false);}
   setMessage(e.message||'Permintaan gagal. Silakan muat ulang.');
  }finally{if(current===sequence.current)setBusy(false);}
 }
 async function load(next=null){await run(async valid=>{const data=await api.read(month,null,next);if(!valid())return;setRows(data.rows);setCursor(data.nextCursor);setSelected(null);setUncertain(false);});}
 function choose(row){setRows(previous=>previous.map(item=>item.studentId===row.studentId&&item.month===row.month?row:item));setSelected(row);setDescription(row.report?.behaviorDescription||'');setPlan(row.report?.followUpPlan||'');setUncertain(false);}
 const editable=selected&&(!selected.report||['draft','revision_requested'].includes(selected.report.status));
 if(!enabled)return <main className="counselor-preview"><h1>Laporan konselor</h1><p>Akses konselor individual belum diaktifkan.</p></main>;
 return <main className="counselor-preview"><h1>Laporan konselor</h1><p>Catatan bulanan sesuai penugasan Anda.</p>
 {message&&<p role="alert">{message}</p>}
 {!authenticated?<form onSubmit={e=>{e.preventDefault();const secret=password;setPassword('');run(async valid=>{await api.login(login,secret);await api.bootstrap();if(valid())setAuthenticated(true);});}}>
  <label>Nama pengguna<input autoComplete="username" value={login} onChange={e=>setLogin(e.target.value)} required disabled={busy}/></label>
  <label>Kata sandi<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required disabled={busy}/></label>
  <button disabled={busy}>Masuk</button>
 </form>:<>
  <button disabled={busy} onClick={()=>{clear();run(async valid=>{try{await api.logout();if(valid())setMessage('Anda sudah keluar.');}finally{if(valid())setAuthenticated(false);}});}}>Keluar</button>
  <section aria-label="Daftar penugasan"><label>Bulan laporan<input type="month" value={month} disabled={busy} onChange={e=>{setMonth(e.target.value);clear();}}/></label>
   <button disabled={busy||!month} onClick={()=>load()}>Muat siswa</button>
   <p>Daftar hanya menampilkan siswa yang ditugaskan kepada Anda pada bulan ini.</p>
   <ul>{rows.map(row=><li key={row.studentId}><button disabled={busy||uncertain} onClick={()=>choose(row)}>{row.name} · {row.report?.status||'Belum ada laporan'}</button></li>)}</ul>
   {cursor&&<button disabled={busy} onClick={()=>load(cursor)}>Halaman berikutnya</button>}
  </section>
  {selected&&<section aria-label="Formulir laporan"><h2>{selected.name} · {selected.month}</h2>
   <p>Status: {selected.report?.status||'Belum dibuat'}</p>
   {selected.report?.revisionNote&&<p>{selected.report.revisionNote}</p>}
   <label>Deskripsi perilaku<textarea value={description} maxLength={4000} disabled={busy||!editable} onChange={e=>setDescription(e.target.value)}/></label>
   <label>Rencana tindak lanjut<textarea value={plan} maxLength={4000} disabled={busy||!editable} onChange={e=>setPlan(e.target.value)}/></label>
   {editable&&<button disabled={busy||uncertain} onClick={()=>run(async valid=>{setUncertain(true);const data=await api.save(selected,description,plan);if(!valid())return;choose({...selected,report:data.report});setMessage('Draft tersimpan.');})}>Simpan draft</button>}
   {editable&&selected.report&&<button disabled={busy||uncertain||description!==selected.report.behaviorDescription||plan!==selected.report.followUpPlan} onClick={()=>run(async valid=>{setUncertain(true);const data=await api.submit(selected);if(!valid())return;choose({...selected,report:data.report});setMessage('Laporan dikirim dan otomatis masuk draft laporan orang tua.');})}>Kirim laporan</button>}
   <button disabled={busy} onClick={()=>run(async valid=>{const data=await api.read(selected.month,selected.studentId);if(valid())choose(data.rows[0]);})}>Muat ulang laporan</button>
   {uncertain&&<p>Muat ulang untuk memastikan versi terbaru. Teks Anda tetap ditampilkan sampai dimuat ulang.</p>}
   {!editable&&<p>Laporan ini sudah dikirim. Konselor tidak dapat mengubahnya.</p>}
  </section>}
 </>}
 {busy&&<p role="status">Sedang memproses…</p>}
 </main>;
}
