// M-130: isolated staff identity-only student navigation, not legacy AdminApp.
// This page never uses the shared-password admin session or direct Supabase.
import {useEffect,useRef,useState} from 'react';
import {
  staffStudentUiRequested,listPreviewStaffStudents,readPreviewStaffStudent,
  updatePreviewStaffStudent,changePreviewStaffStudentStatus,
} from './staffStudentPreviewApi.js';
import {STUDENT_LEVELS,STUDENT_CATEGORIES,
  normalizeStudentCode} from './adminStudentUtils.js';
import './staffStudentPreview.css';
import {staffOidcUiEnabled,STAFF_LOGIN_PATH,logoutStaffPreview}
  from './staffOidcPreviewUiApi.js';

function messageFor(error){
  if(error?.status===401)return 'Sesi staf berakhir. Masuk kembali menggunakan akun staf individual.';
  if(error?.status===403)return 'Izin staf untuk data siswa tidak tersedia atau sudah dicabut.';
  if(error?.status===409)return 'Data siswa sudah berubah. Periksa ulang data terbaru sebelum menyimpan lagi.';
  if(error?.status===422)return 'Periksa kembali data siswa dan kolom yang wajib diisi.';
  return 'Hasil permintaan belum dapat dipastikan. Muat ulang data sebelum mencoba lagi.';
}
function PreviewLocked(){
  return <main className="jg-staff-preview-locked">
    <span className="jg-staff-preview-label">JURNALGENIUS / STAFF PREVIEW</span>
    <h1>Navigasi siswa belum diaktifkan</h1>
    <p>Halaman ini memerlukan aktivasi terpisah dan persetujuan akses staf.
      Data siswa sekolah tidak dapat diakses melalui halaman ini.</p>
    <a href="/">Kembali ke beranda</a>
  </main>;
}
function StudentEdit({student,busy,error,onSave,onCancel}){
  const [values,setValues]=useState({
    name:student.name,code:student.code,
    level:student.level,category:student.category,
    displayAll:student.displayAll,
  });
  function updateCategory(category){
    setValues(v=>({...v,category,
      level:category==='Independent'?v.level:category}));
  }
  function submit(event){
    event.preventDefault();
    if(busy)return;
    const name=values.name.trim().replace(/\s+/g,' ');
    const code=normalizeStudentCode(values.code);
    if(name.length<2||name.length>100||!code||code.length>40
      ||!STUDENT_LEVELS.includes(values.level)
      ||!STUDENT_CATEGORIES.includes(values.category)
      ||(values.category!=='Independent'&&values.category!==values.level)){
      return;
    }
    onSave({name,code,level:values.level,
      category:values.category,displayAll:values.displayAll});
  }
  return <form className="jg-staff-preview-form" onSubmit={submit}>
    <h3>Edit data siswa</h3>
    {error&&<p role="alert" className="jg-staff-preview-error">{error}</p>}
    <label>Nama siswa
      <input required minLength={2} maxLength={100} autoComplete="off"
        disabled={busy} value={values.name}
        onChange={e=>setValues(v=>({...v,name:e.target.value}))}/>
    </label>
    <label>Kode siswa
      <input required maxLength={40} autoComplete="off" disabled={busy}
        value={values.code}
        onChange={e=>setValues(v=>({...v,code:e.target.value.toUpperCase()}))}/>
    </label>
    <div className="jg-staff-preview-form-grid">
      <label>Kategori
        <select value={values.category} disabled={busy}
          onChange={e=>updateCategory(e.target.value)}>
          {STUDENT_CATEGORIES.map(x=><option value={x} key={x}>{x}</option>)}
        </select>
      </label>
      <label>Jenjang
        <select value={values.level}
          disabled={busy||values.category!=='Independent'}
          onChange={e=>setValues(v=>({...v,level:e.target.value}))}>
          {STUDENT_LEVELS.map(x=><option value={x} key={x}>{x}</option>)}
        </select>
      </label>
    </div>
    <label className="jg-staff-preview-checkbox">
      <input type="checkbox" disabled={busy} checked={values.displayAll}
        onChange={e=>setValues(v=>({...v,displayAll:e.target.checked}))}/>
      Tampil pada filter Semua Siswa
    </label>
    <p className="jg-staff-preview-help">
      Perubahan memakai revisi CAS terbaru. Konflik tidak akan dikirim ulang otomatis.
    </p>
    <div className="jg-staff-preview-actions">
      <button type="button" disabled={busy} onClick={onCancel}>Batal</button>
      <button className="jg-staff-preview-primary" type="submit" disabled={busy}>
        {busy?'Menyimpan…':'Simpan perubahan'}
      </button>
    </div>
  </form>;
}
function StaffStudentNavigation(){
  const [cursors,setCursors]=useState([null]);
  const [reload,setReload]=useState(0);
  const currentCursor=cursors[cursors.length-1];
  const [rows,setRows]=useState([]);
  const [nextCursor,setNextCursor]=useState(null);
  const [loading,setLoading]=useState(true);
  const [listError,setListError]=useState('');
  const [detail,setDetail]=useState(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState('');
  const [editing,setEditing]=useState(false);
  const [confirmStatus,setConfirmStatus]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [actionError,setActionError]=useState('');
  const detailAbort=useRef(null);

  useEffect(()=>{
    const controller=new AbortController();
    detailAbort.current?.abort();
    setRows([]);setDetail(null);setEditing(false);setConfirmStatus(false);
    setNextCursor(null);setLoading(true);setListError('');setDetailError('');
    listPreviewStaffStudents({
      limit:20,cursor:currentCursor,signal:controller.signal,
    }).then(data=>{
      if(controller.signal.aborted)return;
      setRows(data.students);setNextCursor(data.nextCursor);
    }).catch(error=>{
      if(controller.signal.aborted||error?.name==='AbortError')return;
      setRows([]);setNextCursor(null);setDetail(null);
      setListError(messageFor(error));
    }).finally(()=>{
      if(!controller.signal.aborted)setLoading(false);
    });
    return ()=>{controller.abort();detailAbort.current?.abort();};
  },[currentCursor,reload]);

  async function openStudent(id){
    if(busy)return;
    detailAbort.current?.abort();
    const controller=new AbortController();
    detailAbort.current=controller;
    setEditing(false);setConfirmStatus(false);setDetail(null);
    setDetailError('');setDetailLoading(true);setNotice('');setActionError('');
    try{
      const result=await readPreviewStaffStudent(id,{signal:controller.signal});
      if(!controller.signal.aborted)setDetail(result);
    }catch(error){
      if(controller.signal.aborted||error?.name==='AbortError')return;
      setDetail(null);setDetailError(messageFor(error));
      if(error?.status===401||error?.status===403)setRows([]);
    }finally{
      if(!controller.signal.aborted)setDetailLoading(false);
    }
  }
  function resetList(){
    setCursors([null]);setReload(n=>n+1);
  }
  function previousPage(){
    if(busy||loading)return;
    setCursors(list=>list.length>1?list.slice(0,-1):list);
  }
  function nextPage(){
    if(busy||loading||!nextCursor)return;
    setCursors(list=>[...list,nextCursor]);
  }
  async function afterMutation(id,kind){
    // A write response has no CAS revision: always fetch the current
    // source-backed M-128 detail rather than guessing revision+1.
    const fresh=await readPreviewStaffStudent(id);
    setDetail(fresh);setEditing(false);setConfirmStatus(false);
    setRows(old=>old.map(item=>item.id===id?{
      id:fresh.student.id,code:fresh.student.code,name:fresh.student.name,
      level:fresh.student.level,category:fresh.student.category,
      isActive:fresh.student.isActive,expectedRevision:fresh.expectedRevision,
    }:item));
    setActionError('');
    setNotice(kind==='status'?'Status siswa berhasil diperbarui.':
      'Data siswa berhasil diperbarui.');
  }
  async function save(values){
    if(!detail||busy)return;
    const {student,expectedRevision}=detail;
    setBusy(true);setDetailError('');setNotice('');setActionError('');
    try{
      await updatePreviewStaffStudent(student.id,values,expectedRevision);
      await afterMutation(student.id,'update');
    }catch(error){
      setEditing(false);setConfirmStatus(false);setDetail(null);
      setActionError(messageFor(error));
      setReload(n=>n+1); // discard stale page/scope and re-fetch
    }finally{setBusy(false);}
  }
  async function changeStatus(){
    if(!detail||busy||!confirmStatus)return;
    const {student,expectedRevision}=detail;
    setBusy(true);setDetailError('');setNotice('');setActionError('');
    try{
      await changePreviewStaffStudentStatus(
        student.id,!student.isActive,expectedRevision);
      await afterMutation(student.id,'status');
    }catch(error){
      setEditing(false);setConfirmStatus(false);setDetail(null);
      setActionError(messageFor(error));
      setReload(n=>n+1); // no automatic mutation retry
    }finally{setBusy(false);}
  }
  return <div className="jg-staff-preview">
    <header className="jg-staff-preview-header">
      <div className="jg-staff-preview-brand">
        <img src="/genius-homeschooling-logo.png" alt="Genius Homeschooling"/>
        <div><span>JURNALGENIUS</span><strong>Navigasi Siswa Staf</strong></div>
      </div>
      <span className="jg-staff-preview-pill">Staff Preview · akses terbatas</span>
    </header>
    <main className="jg-staff-preview-body">
      <div className="jg-staff-preview-intro">
        <span className="jg-staff-preview-label">M-130 / PILOT KANDIDAT</span>
        <h1>Kelola siswa dalam lingkup izin staf</h1>
        <p>Hanya siswa yang secara eksplisit dikelola oleh akun staf yang bisa
          ditampilkan. Daftar dibatasi 20 siswa per halaman dan tidak memuat
          seluruh siswa sekolah.</p>
      </div>
      {notice&&<p className="jg-staff-preview-success" role="status">{notice}</p>}
      {actionError&&<p className="jg-staff-preview-error" role="alert">{actionError}</p>}
      <div className="jg-staff-preview-columns">
        <section className="jg-staff-preview-panel" aria-label="Daftar siswa terotorisasi">
          <div className="jg-staff-preview-panel-head">
            <div><span>LINGKUP STAF</span><h2>Daftar siswa</h2></div>
            <button type="button" disabled={busy||loading} onClick={resetList}>
              Muat ulang
            </button>
          </div>
          {loading&&<p role="status" className="jg-staff-preview-empty">
            Memeriksa izin dan memuat daftar siswa…
          </p>}
          {listError&&<div role="alert" className="jg-staff-preview-error">
            {listError}
          </div>}
          {!loading&&!listError&&rows.length===0&&
            <p className="jg-staff-preview-empty">Tidak ada siswa yang dapat
              ditampilkan dalam lingkup halaman ini.</p>}
          {!loading&&!listError&&rows.length>0&&<div className="jg-staff-preview-table-wrap">
            <table className="jg-staff-preview-table">
              <thead><tr><th>Nama siswa</th><th>Kategori</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>{rows.map(student=><tr key={student.id}>
                <td><strong>{student.name}</strong><small>{student.code} · {student.level}</small></td>
                <td>{student.category}</td>
                <td>{student.isActive?'Aktif':'Nonaktif'}</td>
                <td><button type="button" disabled={busy}
                  onClick={()=>openStudent(student.id)}>
                  Detail
                </button></td>
              </tr>)}</tbody>
            </table>
          </div>}
          <div className="jg-staff-preview-pagination">
            <span>Halaman {cursors.length} · maksimal 20 siswa</span>
            <div>
              <button type="button" disabled={busy||loading||cursors.length===1}
                onClick={previousPage}>Sebelumnya</button>
              <button type="button" disabled={busy||loading||!nextCursor}
                onClick={nextPage}>Berikutnya</button>
            </div>
          </div>
        </section>
        <section className="jg-staff-preview-panel" aria-label="Detail siswa">
          <div className="jg-staff-preview-panel-head">
            <div><span>DATA PER SISWA</span><h2>Detail & revisi</h2></div>
            {detail&&<button type="button" disabled={busy}
              onClick={()=>{setDetail(null);setEditing(false);setConfirmStatus(false);}}>
              Tutup
            </button>}
          </div>
          {detailLoading&&<p className="jg-staff-preview-empty" role="status">
            Memeriksa akses detail dan revisi…
          </p>}
          {detailError&&<p role="alert" className="jg-staff-preview-error">
            {detailError}
          </p>}
          {!detail&&!detailLoading&&!detailError&&
            <p className="jg-staff-preview-empty">
              Pilih siswa dari daftar untuk memeriksa data dan hak akses terbaru.
            </p>}
          {detail&&!detailLoading&&<div className="jg-staff-preview-detail">
            <div className="jg-staff-preview-student">
              <div><span className="jg-staff-preview-label">DATA TEROTORISASI</span>
                <h3>{detail.student.name}</h3><p>{detail.student.code}</p>
              </div>
              <span className="jg-staff-preview-revision">
                Revisi CAS #{detail.expectedRevision}
              </span>
            </div>
            <dl>
              <div><dt>Kategori</dt><dd>{detail.student.category}</dd></div>
              <div><dt>Jenjang</dt><dd>{detail.student.level}</dd></div>
              <div><dt>Status</dt><dd>{detail.student.isActive?'Aktif':'Nonaktif'}</dd></div>
              <div><dt>Filter Semua Siswa</dt><dd>{detail.student.displayAll?'Ya':'Tidak'}</dd></div>
            </dl>
            {!editing&&<div className="jg-staff-preview-actions">
              <button type="button" disabled={busy} onClick={()=>{setEditing(true);setConfirmStatus(false);setDetailError('');}}>
                Edit data
              </button>
              <button type="button" disabled={busy} onClick={()=>{setConfirmStatus(v=>!v);setDetailError('');}}>
                {detail.student.isActive?'Nonaktifkan…':'Aktifkan…'}
              </button>
            </div>}
            {confirmStatus&&!editing&&<div className="jg-staff-preview-confirm">
              <p>Konfirmasi perubahan status untuk <strong>{detail.student.name}</strong>?</p>
              <div className="jg-staff-preview-actions">
                <button type="button" disabled={busy}
                  onClick={()=>setConfirmStatus(false)}>Batal</button>
                <button type="button" disabled={busy} className="jg-staff-preview-primary"
                  onClick={changeStatus}>
                  {busy?'Menyimpan…':'Ya, ubah status'}
                </button>
              </div>
            </div>}
            {editing&&<StudentEdit key={detail.student.id}
              student={detail.student} busy={busy} error={detailError}
              onCancel={()=>setEditing(false)} onSave={save}/>}
          </div>}
        </section>
      </div>
      <p className="jg-staff-preview-footnote">
        Halaman ini tidak memakai sesi admin bersama. Setiap daftar, detail, dan
        perubahan meminta verifikasi sesi staf individual. Konflik revisi atau
        pencabutan izin menghentikan proses tanpa mengulangi perubahan otomatis.
      </p>
    </main>
  </div>;
}
export default function StaffStudentPreviewPage(){
  if(!staffStudentUiRequested(import.meta.env)
    ||import.meta.env.VITE_JG_STAFF_STUDENT_UI_MODE!=='preview')
    return <PreviewLocked/>;
  return staffOidcUiEnabled(import.meta.env)?<StaffStudentSessionShell/>:<StaffStudentNavigation/>;
}

function StaffStudentSessionShell(){
  const [suspended,setSuspended]=useState(false);
  const [pending,setPending]=useState(false);
  const [result,setResult]=useState('');
  const inFlight=useRef(false);
  async function logout(){
    if(inFlight.current)return;
    inFlight.current=true;
    setSuspended(true);setPending(true);setResult('');
    try{
      await logoutStaffPreview();
      setResult('Sesi staf telah diakhiri.');
    }catch{
      // Cached student content is removed even when revocation is uncertain.
      setResult('Pengakhiran sesi belum terkonfirmasi. Hubungi pengelola jika perlu.');
    }finally{setPending(false);inFlight.current=false;}
  }
  return <div className="jg-staff-preview">
    <div className="jg-staff-auth-bar" aria-label="Sesi staf individual">
      <a className="jg-staff-auth-login" href={STAFF_LOGIN_PATH}>Masuk dengan akun staf</a>
      {!suspended&&import.meta.env.VITE_JG_TEACHER_ADMIN_UI_MODE==='preview'&&<a className="jg-staff-auth-login" href="/staff-preview/teachers">Administrasi guru</a>}
      {!suspended&&import.meta.env.VITE_JG_CLEAN_REPORT_UI_MODE==='preview'&&<a className="jg-staff-auth-login" href="/staff-preview/reports">Laporan akademik clean</a>}
      {!suspended&&<button type="button" onClick={logout} disabled={pending}>Keluar sesi staf</button>}
      {pending&&<span role="status">Mengakhiri sesi…</span>}
      {result&&<span role="status">{result}</span>}
    </div>
    {!suspended&&<StaffStudentNavigation/>}
    {suspended&&<main className="jg-staff-preview-locked">
      <h1>Data siswa disembunyikan</h1>
      <p>Masuk kembali menggunakan akun staf individual untuk membuka data yang diizinkan.</p>
    </main>}
  </div>;
}
