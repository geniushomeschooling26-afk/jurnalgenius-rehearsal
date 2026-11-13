import React,{useState,useRef} from 'react';
import {createCounselorAdminApi} from './counselorAdminApi.js';
import '../students/staffStudentPreview.css';
const api=createCounselorAdminApi(),enabled=import.meta.env.VITE_JG_COUNSELOR_ADMIN_UI_MODE==='preview';
export default function CounselorAdminPreviewPage(){
 const [teachers,setTeachers]=useState([]),[students,setStudents]=useState([]),[teacherCursor,setTeacherCursor]=useState(null),[studentCursor,setStudentCursor]=useState(null);
 const [teacher,setTeacher]=useState(null),[student,setStudent]=useState(null),[account,setAccount]=useState(null),[grant,setGrant]=useState(null);
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7)),[login,setLogin]=useState(''),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[uncertain,setUncertain]=useState(false);const running=useRef(false);
 function clearGrant(){setGrant(null);setStudent(null);setStudents([]);setStudentCursor(null);}
 function clearAll(){setTeachers([]);setTeacherCursor(null);setTeacher(null);setAccount(null);clearGrant();setPassword('');setLogin('');}
 async function run(work){if(running.current)return;running.current=true;setBusy(true);setNotice('');try{await work();}catch(e){if(e.status===401||e.status===403)clearAll();setNotice(e.status===409?'Versi berubah. Muat ulang data sebelum mengubah kembali.':e.status===401||e.status===403?'Akses staf tidak tersedia atau sudah dicabut.':'Permintaan belum dapat dipastikan. Muat ulang data.');}finally{running.current=false;setBusy(false);}}
 async function loadTeachers(cursor=null){await run(async()=>{clearAll();const r=await api.call({action:'teachers',cursor});setTeachers(r.rows);setTeacherCursor(r.nextCursor);setUncertain(false);});}
 async function chooseTeacher(row){await run(async()=>{setTeacher(row);setAccount(null);clearGrant();setPassword('');setLogin('');setAccount(await api.call({action:'read_account',teacherId:row.id}));setUncertain(false);});}
 async function loadStudents(cursor=null){await run(async()=>{clearGrant();const r=await api.call({action:'students',teacherId:teacher.id,cursor});setStudents(r.rows);setStudentCursor(r.nextCursor);});}
 async function chooseStudent(row){await run(async()=>{setStudent(row);setGrant(null);setGrant(await api.call({action:'read_grant',teacherId:teacher.id,studentId:row.id,month}));setUncertain(false);});}
 async function reload(){await run(async()=>{setAccount(await api.call({action:'read_account',teacherId:teacher.id}));if(student)setGrant(await api.call({action:'read_grant',teacherId:teacher.id,studentId:student.id,month}));setUncertain(false);});}
 async function mutate(action,extra){await run(async()=>{setUncertain(true);const isGrant=action==='grant';await api.call({action,teacherId:teacher.id,expectedRevision:(isGrant?grant:account).revision,...extra});
 if(isGrant)setGrant(await api.call({action:'read_grant',teacherId:teacher.id,studentId:student.id,month}));
 else{setAccount(await api.call({action:'read_account',teacherId:teacher.id}));clearGrant();}
 setUncertain(false);setNotice('Perubahan tersimpan.');});}
 if(!enabled)return <main className="jg-staff-preview-locked"><h1>Administrasi konselor belum diaktifkan</h1><p>Halaman kandidat, akses sekolah belum disetujui.</p></main>;
 return <main className="jg-staff-preview"><h1>Pengelolaan Konselor</h1><p>Hanya akun dan siswa dalam penugasan staf individual.</p>
 {notice&&<p role="alert">{notice}</p>}
 <p><a href="/api/admin/staff-oidc/start">Masuk dengan akun staf individual</a></p>
 <button disabled={busy} onClick={()=>loadTeachers()}>Muat konselor</button>
 <ul>{teachers.map(t=><li key={t.id}><button disabled={busy||uncertain} onClick={()=>chooseTeacher(t)}>{t.name}</button></li>)}</ul>
 {teacherCursor&&<button disabled={busy||uncertain} onClick={()=>loadTeachers(teacherCursor)}>Konselor berikutnya</button>}
 {teacher&&account&&<section aria-label="Akun konselor"><h2>{teacher.name}</h2><p>Status: {account.revision===-1?'Belum memiliki akun':account.enabled?'Aktif':'Nonaktif'}</p><p>Revisi: {account.revision}</p>
 {account.login&&<p>Nama pengguna: {account.login}</p>}
 <form onSubmit={e=>{e.preventDefault();const secret=password;setPassword('');mutate(account.revision===-1?'provision':'reset',account.revision===-1?{login,password:secret}:{password:secret});}}>
 {account.revision===-1&&<label>Nama pengguna<input value={login} onChange={e=>setLogin(e.target.value)} required pattern="[a-z0-9][a-z0-9._-]{2,63}" disabled={busy||uncertain}/></label>}
 <label>{account.revision===-1?'Password awal':'Password baru'}<input type="password" autoComplete="new-password" minLength={12} maxLength={200} value={password} required disabled={busy||uncertain} onChange={e=>setPassword(e.target.value)}/></label>
 <button disabled={busy||uncertain||(!teacher.active&&account.revision===-1)}>{account.revision===-1?'Buat akun nonaktif':'Reset password dan cabut sesi'}</button></form>
 {account.revision>=0&&<button disabled={busy||uncertain||(!teacher.active&&!account.enabled)} onClick={()=>mutate('status',{enabled:!account.enabled})}>{account.enabled?'Nonaktifkan akun':'Aktifkan akun'}</button>}
 <button disabled={busy} onClick={reload}>Muat ulang data</button>
 {uncertain&&<p>Hasil sebelumnya belum pasti; jangan ulangi perubahan sebelum memuat ulang.</p>}
 {account.revision>=0&&<section aria-label="Penugasan siswa"><h2>Penugasan siswa</h2><label>Bulan laporan<input type="month" value={month} disabled={busy||uncertain} onChange={e=>{setMonth(e.target.value);setStudent(null);setGrant(null);}}/></label>
 <button disabled={busy||uncertain||!month} onClick={()=>loadStudents()}>Muat siswa</button>
 <ul>{students.map(s=><li key={s.id}><button disabled={busy||uncertain} onClick={()=>chooseStudent(s)}>{s.name}</button></li>)}</ul>
 {studentCursor&&<button disabled={busy||uncertain} onClick={()=>loadStudents(studentCursor)}>Siswa berikutnya</button>}
 {student&&grant&&<section><h3>{student.name} · {month}</h3><p>{grant.enabled?'Ditugaskan':'Belum ditugaskan'} · revisi {grant.revision}</p>
 <button disabled={busy||uncertain||(!grant.enabled&&(!student.active||!account.enabled||!teacher.active))} onClick={()=>mutate('grant',{studentId:student.id,month,enabled:!grant.enabled})}>{grant.enabled?'Cabut penugasan':'Berikan penugasan'}</button></section>}</section>}
 </section>}
 {busy&&<p role="status">Sedang memproses…</p>}</main>;
}
