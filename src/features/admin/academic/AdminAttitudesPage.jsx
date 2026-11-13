import { useEffect, useMemo, useState } from 'react';
import { getAdminStudents } from '../students/adminStudentApi.js';
import { getAcademicAttitudes, saveAcademicAttitudes } from './adminAcademicApi.js';
import './adminAcademic.css';

const ASPECTS=[
  ['kerajinan','Kerajinan'],['kesopanan','Kesopanan'],['kedisiplinan','Kedisiplinan'],
  ['tanggungJawab','Tanggung Jawab'],['toleransi','Toleransi'],['komunikasi','Komunikasi'],
];
const EMPTY=Object.fromEntries(ASPECTS.map(([id])=>[id,'']));
function jakartaMonth(){
  const p=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',timeZone:'Asia/Jakarta'}).formatToParts(new Date());
  return p.find(x=>x.type==='year')?.value+'-'+p.find(x=>x.type==='month')?.value;
}
export default function AdminAttitudesPage({onSessionExpired}) {
  const [students,setStudents]=useState([]);
  const [studentId,setStudentId]=useState('');
  const [month,setMonth]=useState(jakartaMonth);
  const [record,setRecord]=useState(null);
  const [grades,setGrades]=useState(EMPTY);
  const [dirty,setDirty]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  useEffect(()=>{
    const controller=new AbortController();
    getAdminStudents(controller.signal).then(result=>setStudents(result.students||[])).catch(err=>{
      if(err.name==='AbortError')return;
      if(err.status===401)onSessionExpired?.(err);
      else setError(err.message);
    });
    return ()=>controller.abort();
  },[onSessionExpired]);
  useEffect(()=>{
    if(!studentId||!month){setRecord(null);setGrades(EMPTY);return;}
    const controller=new AbortController();
    setRecord(null);setGrades(EMPTY);setDirty(false);setLoading(true);setError('');
    getAcademicAttitudes(studentId,month,controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setRecord(result.attitude);
      setGrades(Object.fromEntries(ASPECTS.map(([id])=>[id,result.attitude[id]||''])));
    }).catch(err=>{
      if(controller.signal.aborted||err.name==='AbortError')return;
      if(err.status===401)onSessionExpired?.(err);
      else setError(err.message);
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[studentId,month,onSessionExpired]);
  const filled=useMemo(()=>Object.values(grades).filter(Boolean).length,[grades]);
  function selectChange(setValue,value){
    if(dirty&&!window.confirm('Nilai sikap yang belum disimpan akan dibuang. Lanjutkan?'))return;
    setNotice('');setValue(value);
  }
  async function save(event){
    event.preventDefault();
    if(!record||loading||busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await saveAcademicAttitudes(studentId,month,{expectedVersion:record.version,...grades});
      setRecord(result.attitude);
      setGrades(Object.fromEntries(ASPECTS.map(([id])=>[id,result.attitude[id]||''])));
      setDirty(false);
      setNotice('Draf penilaian sikap bulanan disimpan.');
    }catch(err){
      if(err.status===401){onSessionExpired?.(err);return;}
      setError(err.code==='VERSION_CONFLICT'?'Data sudah berubah. Pilih kembali siswa/bulan untuk memuat versi terbaru.':err.message);
    }finally{setBusy(false);}
  }
  return (
    <div className="admin-dashboard admin-academic">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Laporan Akademik</span><h1>Penilaian Sikap Bulanan</h1>
          <p>Enam indikator mengikuti blanko laporan orang tua. Nilai hanya diisi oleh admin akademik.</p></div>
      </section>
      {error&&<div className="admin-form-error" role="alert">{error}</div>}
      {notice&&<div className="admin-success-notice" role="status">{notice}</div>}
      <section className="admin-panel admin-academic-panel">
        <div className="admin-academic-toolbar">
          <label>Pilih siswa
            <select value={studentId} disabled={busy||loading} onChange={e=>selectChange(setStudentId,e.target.value)}>
              <option value="">-- Pilih siswa --</option>
              {students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.level} · {s.code}</option>)}
            </select>
          </label>
          <label>Bulan laporan
            <input type="month" value={month} disabled={busy||loading}
              onChange={e=>e.target.value&&selectChange(setMonth,e.target.value)} />
          </label>
        </div>
        <p className="admin-academic-caption">Skala A–D masih <strong>rancangan sementara</strong> dan harus ditetapkan oleh pengelola akademik sebelum laporan orang tua dapat difinalisasi. Tidak ada penilaian otomatis dari catatan pengajar atau konselor.</p>
        {loading&&<p role="status">Memuat penilaian...</p>}
        {record&&!loading&&<form onSubmit={save}>
          <div className="admin-academic-grade-list">
            {ASPECTS.map(([id,label])=><label key={id}>
              <span>{label}</span>
              <select value={grades[id]} disabled={busy} onChange={e=>{setGrades(x=>({...x,[id]:e.target.value}));setDirty(true);}}>
                <option value="">Belum dinilai</option>
                {['A','B','C','D'].map(v=><option key={v} value={v}>{v}</option>)}
              </select>
            </label>)}
          </div>
          <div className="admin-academic-actions">
            <small>{filled} dari 6 indikator terisi · Draf versi {record.version||'baru'}</small>
            <button type="submit" className="admin-primary-btn" disabled={busy||!dirty}>
              {busy?'Menyimpan...':'Simpan Draf Sikap'}
            </button>
          </div>
        </form>}
      </section>
    </div>
  );
}
