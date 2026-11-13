import { useEffect, useState } from 'react';
import { getAdminStudents } from '../students/adminStudentApi.js';
import { getAcademicProfile, saveAcademicProfile } from './adminAcademicApi.js';
import './adminAcademic.css';

const FIELDS = [
  {id:'nis',label:'Nomor Induk Siswa (NIS)',limit:40},
  {id:'className',label:'Kelas / Tingkat',limit:60},
  {id:'birthPlace',label:'Tempat Lahir',limit:100},
  {id:'birthDate',label:'Tanggal Lahir',type:'date'},
  {id:'program',label:'Program Homeschooling',limit:120},
  {id:'guardianName',label:'Nama Orang Tua / Wali',limit:160},
  {id:'guardianPhone',label:'No. Telepon Orang Tua / Wali',limit:40},
  {id:'guardianAddress',label:'Alamat Orang Tua / Wali',limit:1500,multiline:true},
  {id:'registeredOn',label:'Tanggal Registrasi',type:'date'},
];
const EMPTY = Object.fromEntries(FIELDS.map(f=>[f.id,'']));

export default function AdminAcademicProfilePage({onSessionExpired}) {
  const [students,setStudents]=useState([]);
  const [studentId,setStudentId]=useState('');
  const [profile,setProfile]=useState(null);
  const [values,setValues]=useState(EMPTY);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [dirty,setDirty]=useState(false);

  useEffect(()=>{
    const controller=new AbortController();
    getAdminStudents(controller.signal).then(data=>setStudents(data.students||[])).catch(err=>{
      if(err.name==='AbortError')return;
      if(err.status===401)onSessionExpired?.(err);
      else setError(err.message);
    });
    return ()=>controller.abort();
  },[onSessionExpired]);

  useEffect(()=>{
    if(!studentId){setProfile(null);setValues(EMPTY);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    setProfile(null);setValues(EMPTY);setDirty(false);
    getAcademicProfile(studentId,controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setProfile(result.profile);
      setValues(Object.fromEntries(FIELDS.map(f=>[f.id,result.profile[f.id]||''])));
    }).catch(err=>{
      if(controller.signal.aborted||err.name==='AbortError')return;
      if(err.status===401)onSessionExpired?.(err);
      else setError(err.message);
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[studentId,onSessionExpired]);

  function chooseStudent(id){
    if(dirty&&!window.confirm('Ada biodata yang belum disimpan. Abaikan perubahan?'))return;
    setNotice('');setStudentId(id);
  }
  async function save(event){
    event.preventDefault();
    if(!studentId||!profile||busy||loading)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await saveAcademicProfile(studentId,{expectedVersion:profile.version,...values});
      setProfile(result.profile);
      setValues(Object.fromEntries(FIELDS.map(f=>[f.id,result.profile[f.id]||''])));
      setDirty(false);
      setNotice('Biodata akademik berhasil disimpan.');
    }catch(err){
      if(err.status===401){onSessionExpired?.(err);return;}
      setError(err.code==='VERSION_CONFLICT'?'Data telah berubah. Pilih ulang siswa untuk memuat versi terbaru.':err.message);
    }finally{setBusy(false);}
  }

  const student=students.find(s=>s.id===studentId);
  return (
    <div className="admin-dashboard admin-academic">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Master Data Privat</span><h1>Biodata Akademik &amp; Wali</h1>
          <p>Data untuk laporan orang tua. Tidak ditampilkan pada Jurnal Harian dan IFP.</p></div>
      </section>
      {error&&<div className="admin-form-error" role="alert">{error}</div>}
      {notice&&<div className="admin-success-notice" role="status">{notice}</div>}
      <section className="admin-panel admin-academic-panel">
        <label className="admin-academic-student">Pilih siswa
          <select value={studentId} disabled={busy||loading} onChange={e=>chooseStudent(e.target.value)}>
            <option value="">-- Pilih siswa --</option>
            {students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.level} · {s.code}</option>)}
          </select>
        </label>
        {student&&<p className="admin-academic-caption">Jenjang: {student.level}. Jenjang dan kategori tetap dikelola melalui menu Siswa.</p>}
        {loading&&<p role="status">Memuat biodata...</p>}
        {profile&&!loading&&<form onSubmit={save} className="admin-academic-form">
          {FIELDS.map(field=><label key={field.id}>
            <span>{field.label}</span>
            {field.multiline
              ? <textarea rows={3} maxLength={field.limit} value={values[field.id]} disabled={busy} onChange={e=>{setValues(x=>({...x,[field.id]:e.target.value}));setDirty(true);}}/>
              : <input type={field.type||'text'} maxLength={field.limit} value={values[field.id]} disabled={busy}
                  onChange={e=>{setValues(x=>({...x,[field.id]:e.target.value}));setDirty(true);}}/>}
          </label>)}
          <div className="admin-academic-actions">
            <small>Versi {profile.version||'baru'} · Isian kosong tidak akan diisi otomatis.</small>
            <button className="admin-primary-btn" disabled={busy||!dirty} type="submit">{busy?'Menyimpan...':'Simpan Biodata'}</button>
          </div>
        </form>}
      </section>
    </div>
  );
}
