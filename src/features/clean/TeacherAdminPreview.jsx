import React,{useEffect,useRef,useState} from 'react';
import {createCleanClient,cleanUiError,jakartaMonth} from './cleanApi.js';
import {staffOidcUiEnabled,logoutStaffPreview,STAFF_LOGIN_PATH} from '../admin/students/staffOidcPreviewUiApi.js';
import './cleanPreview.css';
const enabled=import.meta.env.VITE_JG_TEACHER_ADMIN_UI_MODE==='preview'&&staffOidcUiEnabled(import.meta.env);
const api=createCleanClient('teacherAdmin'),empty=()=>({rows:[],nextCursor:null});
const passwordPattern=/^[A-Za-z0-9_-]{32}$/;
export default function TeacherAdminPreview(){
 const [teachers,setTeachers]=useState(empty),[subjects,setSubjects]=useState(empty),[students,setStudents]=useState(empty);
 const [teacher,setTeacher]=useState(null),[subject,setSubject]=useState(null),[student,setStudent]=useState(null),[account,setAccount]=useState(null),[assignment,setAssignment]=useState(null);
 const [month,setMonth]=useState(jakartaMonth),[login,setLogin]=useState(''),[credential,setCredential]=useState(null),[handoff,setHandoff]=useState(false),[confirmReset,setConfirmReset]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[uncertain,setUncertain]=useState(false),[suspended,setSuspended]=useState(false);
 const running=useRef(false),secretEpoch=useRef(0);
 function eraseCredential(){secretEpoch.current++;setCredential(null);setHandoff(false);}
 useEffect(()=>{
  const hide=()=>{secretEpoch.current++;setCredential(null);setHandoff(false);};
  const visibility=()=>{if(document.visibilityState==='hidden')hide();};
  window.addEventListener('pagehide',hide);document.addEventListener('visibilitychange',visibility);
  return()=>{window.removeEventListener('pagehide',hide);document.removeEventListener('visibilitychange',visibility);secretEpoch.current++;};
 },[]);
 function clearSelection(){setSubjects(empty());setStudents(empty());setSubject(null);setStudent(null);setAssignment(null);}
 function clearAll(){eraseCredential();setTeachers(empty());setTeacher(null);setAccount(null);setLogin('');setConfirmReset(false);clearSelection();setUncertain(false);}
 async function run(work,{mutation=false}={}){if(running.current)return;running.current=true;setBusy(true);setNotice('');try{await work();}catch(e){eraseCredential();setConfirmReset(false);if(e.status===401||e.status===403)clearAll();else if(mutation){setUncertain(true);setAccount(null);setAssignment(null);}setNotice(e.status===409?'Data berubah atau akun sudah ada. Muat ulang sebelum melakukan perubahan.':cleanUiError(e.status).message);}finally{running.current=false;setBusy(false);}}
 async function listTeachers(cursor=null){await run(async()=>{clearAll();const r=await api.call({action:'teachers',cursor});setTeachers({rows:r.rows,nextCursor:r.nextCursor});});}
 async function chooseTeacher(id){const row=teachers.rows.find(x=>x.id===id)||null;await run(async()=>{eraseCredential();setTeacher(row);setAccount(null);setLogin('');setConfirmReset(false);clearSelection();setUncertain(false);if(row)setAccount(await api.call({action:'read_account',teacherId:row.id}));});}
 async function reload(){await run(async()=>{eraseCredential();setAccount(null);setAssignment(null);setConfirmReset(false);setAccount(await api.call({action:'read_account',teacherId:teacher.id}));setUncertain(false);});}
 async function lists(kind,cursor=null){await run(async()=>{setAssignment(null);if(kind==='subjects'){setSubject(null);setSubjects(empty());}else{setStudent(null);setStudents(empty());}const r=await api.call({action:kind,teacherId:teacher.id,cursor});(kind==='subjects'?setSubjects:setStudents)({rows:r.rows,nextCursor:r.nextCursor});});}
 const assignmentArgs=()=>({teacherId:teacher.id,studentId:student.id,subjectId:subject.id,month});
 async function readAssignment(){await run(async()=>{setAssignment(null);setAssignment(await api.call({action:'read_assignment',...assignmentArgs()}));});}
 async function changeAccount(action,extra={}){if(!account||uncertain||credential)return;const previous=account,epoch=secretEpoch.current;await run(async()=>{
  const result=await api.call({action,teacherId:teacher.id,expectedRevision:previous.revision,...extra});
  if(result.teacherId!==teacher.id||result.revision!==previous.revision+1)throw cleanUiError();
  const creates=action==='provision'||action==='reset';
  if(creates&&(!passwordPattern.test(result.generatedPassword||'')||result.enabled!==false))throw cleanUiError();
  if(!creates&&(Object.hasOwn(result,'generatedPassword')||result.enabled!==extra.enabled))throw cleanUiError();
  setAccount({success:true,teacherId:teacher.id,revision:result.revision,enabled:result.enabled,login:action==='provision'?extra.login:previous.login});clearSelection();setLogin('');setConfirmReset(false);setHandoff(false);setUncertain(false);
  if(creates){if(epoch===secretEpoch.current&&document.visibilityState!=='hidden'){setCredential(result.generatedPassword);setNotice('Akun nonaktif. Serahkan password sekali tampil secara aman.');}else{setNotice('Password tidak ditampilkan karena halaman ditinggalkan. Akun tetap nonaktif; muat ulang dan lakukan reset baru bila diperlukan.');}}
  else setNotice(result.enabled?'Akun guru aktif.':'Akun guru nonaktif dan sesi lama dicabut.');
 },{mutation:true});}
 async function changeAssignment(){if(!assignment||uncertain||credential)return;const v=assignment;await run(async()=>{const r=await api.call({action:'assignment',...assignmentArgs(),enabled:!v.enabled,expectedRevision:v.revision});if(r.teacherId!==teacher.id||r.revision!==v.revision+1||r.enabled!==!v.enabled)throw cleanUiError();setAssignment({...v,revision:r.revision,enabled:r.enabled});setNotice(r.enabled?'Penugasan aktif.':'Penugasan dicabut.');},{mutation:true});}
 async function logout(){await run(async()=>{setSuspended(true);clearAll();try{await logoutStaffPreview();setNotice('Sesi staf telah diakhiri.');}catch{setNotice('Pengakhiran sesi belum terkonfirmasi. Data disembunyikan; hubungi pengelola.');}});}
 const locked=busy||Boolean(credential),canAssign=account?.enabled&&teacher?.active&&student?.active&&subject?.active;
 if(!enabled)return <main className="jg-clean locked"><h1>Administrasi guru belum diaktifkan</h1><p>Halaman kandidat, bukan layanan produksi.</p></main>;
 return <main className="jg-clean"><header><img src="/genius-homeschooling-logo.png" alt="Genius Homeschooling"/><div><span>PREVIEW INTERNAL</span><h1>Administrasi Guru</h1></div></header><div className="jg-clean-body">
 <section><h2>Akses staf individual</h2><p>Hanya guru, mata pelajaran dan siswa dalam scope operator. Tidak menggunakan sesi admin bersama.</p><a href={STAFF_LOGIN_PATH}>Masuk dengan akun staf individual</a> <a href="/staff-preview/students">Kembali ke siswa</a>
 {!suspended&&<div className="actions"><button disabled={busy} onClick={logout}>Keluar sesi staf</button><button disabled={locked} onClick={()=>listTeachers()}>Muat guru ditugaskan</button><button disabled={busy} onClick={clearAll}>Bersihkan data tampilan</button></div>}
 {suspended?<p>Data disembunyikan. Masuk kembali untuk mengakses administrasi.</p>:<><label>Guru<select aria-label="Guru" value={teacher?.id||''} disabled={locked} onChange={e=>chooseTeacher(e.target.value)}><option value="">Pilih guru</option>{teachers.rows.map(t=><option key={t.id} value={t.id}>{t.name}{!t.active?' (nonaktif)':''}</option>)}</select></label>{teachers.nextCursor&&<button disabled={locked} onClick={()=>listTeachers(teachers.nextCursor)}>Guru berikutnya</button>}</>}</section>
 {notice&&<p role="alert" className="jg-clean-notice">{notice}</p>}
 {credential&&<section aria-label="Kredensial sekali tampil"><h2>Password sekali tampil</h2><p>Akun tetap nonaktif. Verifikasi identitas guru dan serahkan password melalui kanal aman. Jangan simpan di chat atau catatan publik. Password ini tidak dapat dibaca lagi dari sistem.</p><output aria-label="Password baru sekali tampil" data-testid="teacher-generated-password">{credential}</output><p>Nama pengguna: {account?.login}</p><button disabled={busy} onClick={()=>{eraseCredential();setNotice('Password dihapus dari tampilan. Aktifkan akun hanya setelah penyerahan terverifikasi.');}}>Tutup password</button></section>}
 {teacher&&<section><h2>{teacher.name}</h2>{account&&<><p>Status akun: {account.revision===-1?'Belum dibuat':account.enabled?'Aktif':'Nonaktif'} · Revisi {account.revision}</p>{account.login&&<p>Nama pengguna: {account.login}</p>}</>}
 <button disabled={locked} onClick={reload}>Muat ulang akun</button>{uncertain&&<p>Hasil sebelumnya belum pasti. Muat ulang akun dan penugasan sebelum perubahan baru. Jika password hilang, lakukan reset baru setelah pemeriksaan.</p>}
 {account&&account.revision===-1&&<form onSubmit={e=>{e.preventDefault();changeAccount('provision',{login});}}><fieldset disabled={locked||uncertain||!teacher.active}><label>Nama pengguna<input value={login} autoComplete="off" required pattern="[a-z0-9][a-z0-9._-]{2,63}" onChange={e=>setLogin(e.target.value)}/></label><button className="primary">Buat akun nonaktif</button></fieldset></form>}
 {account&&account.revision>=0&&<fieldset disabled={locked||uncertain}><label className="check"><input type="checkbox" checked={confirmReset} onChange={e=>setConfirmReset(e.target.checked)}/>Saya memahami reset mencabut semua sesi guru dan menonaktifkan akun</label><button disabled={!confirmReset} onClick={()=>changeAccount('reset')}>Reset password dan cabut sesi</button>
 {!account.enabled&&<label className="check"><input type="checkbox" checked={handoff} onChange={e=>setHandoff(e.target.checked)}/>Identitas guru dan penyerahan kredensial telah saya verifikasi</label>}
 <button className="primary" disabled={!account.enabled&&(!handoff||!teacher.active)} onClick={()=>changeAccount('status',{enabled:!account.enabled})}>{account.enabled?'Nonaktifkan akun':'Aktifkan akun'}</button></fieldset>}</section>}
 {teacher&&account&&account.revision>=0&&!credential&&<section><h2>Penugasan guru</h2><p>Setiap izin berlaku untuk satu guru, siswa, mata pelajaran dan bulan. Perubahan memakai revision terbaru.</p><fieldset disabled={busy||uncertain}><label>Bulan penugasan<input type="month" value={month} onChange={e=>{setMonth(e.target.value);setAssignment(null);}}/></label><button onClick={()=>lists('subjects')}>Muat mata pelajaran ditugaskan</button>
 <label>Mata pelajaran<select aria-label="Mata pelajaran" value={subject?.id||''} onChange={e=>{setSubject(subjects.rows.find(s=>s.id===e.target.value)||null);setAssignment(null);}}><option value="">Pilih mata pelajaran</option>{subjects.rows.map(s=><option key={s.id} value={s.id}>{s.name}{!s.active?' (nonaktif)':''}</option>)}</select></label>{subjects.nextCursor&&<button onClick={()=>lists('subjects',subjects.nextCursor)}>Mata pelajaran berikutnya</button>}
 <button onClick={()=>lists('students')}>Muat siswa dalam scope</button><label>Siswa<select aria-label="Siswa" value={student?.id||''} onChange={e=>{setStudent(students.rows.find(s=>s.id===e.target.value)||null);setAssignment(null);}}><option value="">Pilih siswa</option>{students.rows.map(s=><option key={s.id} value={s.id}>{s.name}{!s.active?' (nonaktif)':''}</option>)}</select></label>{students.nextCursor&&<button onClick={()=>lists('students',students.nextCursor)}>Siswa berikutnya</button>}
 <button disabled={!subject||!student||!month} onClick={readAssignment}>Periksa penugasan</button>{assignment&&<div className="student-card"><h3>{student.name} · {subject.name}</h3><p>{month} · {assignment.enabled?'Aktif':'Belum aktif'} · Revisi {assignment.revision}</p><button className="primary" disabled={!assignment.enabled&&!canAssign} onClick={changeAssignment}>{assignment.enabled?'Cabut penugasan':'Berikan penugasan'}</button></div>}</fieldset></section>}
 {busy&&<p role="status">Sedang memproses…</p>}</div></main>;
}
