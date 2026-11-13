import { useEffect, useMemo, useState } from 'react';
import { fetchAdminCounselorReports } from './adminCounselorApi.js';
import './adminCounselor.css';

// M-053: counselor reports are included in internal parent-report drafts on
// submit. Admin approval is no longer a required step or a UI action.
// Old verified/revision-requested records remain visible as history.
const STATUS = {
  submitted: 'Terkirim · Masuk Draf Laporan',
  revision_requested: 'Perlu Revisi (Riwayat)',
  verified: 'Terverifikasi (Arsip Lama)',
};
function jakartaMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    year:'numeric', month:'2-digit', timeZone:'Asia/Jakarta',
  }).formatToParts(new Date());
  return parts.find(p=>p.type==='year')?.value+'-'+parts.find(p=>p.type==='month')?.value;
}

export default function AdminCounselorPage({onSessionExpired}) {
  const [month,setMonth]=useState(jakartaMonth);
  const [status,setStatus]=useState('all');
  const [page,setPage]=useState(1);
  const [reports,setReports]=useState([]);
  const [hasMore,setHasMore]=useState(false);
  const [selectedId,setSelectedId]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [refreshKey,setRefreshKey]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    fetchAdminCounselorReports({month,status,page},controller.signal)
      .then(result=>{
        if(controller.signal.aborted)return;
        setReports(Array.isArray(result.reports)?result.reports:[]);
        setHasMore(Boolean(result.hasMore));
      })
      .catch(err=>{
        if(controller.signal.aborted||err.name==='AbortError')return;
        if(err.status===401){onSessionExpired?.(err);return;}
        setReports([]);
        setError(err.message||'Laporan konselor belum dapat dimuat.');
      }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[month,status,page,refreshKey,onSessionExpired]);
  const selected=useMemo(()=>reports.find(r=>r.id===selectedId)||null,[reports,selectedId]);
  function changeFilters(patch){
    setSelectedId('');setError('');setPage(1);
    if(patch.month!==undefined)setMonth(patch.month);
    if(patch.status!==undefined)setStatus(patch.status);
  }

  return <div className="admin-dashboard admin-counselor">
    <section className="admin-page-heading">
      <div>
        <span className="admin-kicker">Laporan Akademik</span>
        <h1>Daftar Laporan Konselor</h1>
        <p>Laporan konselor otomatis masuk ke draf laporan orang tua setelah konselor menekan Kirim. Tidak perlu persetujuan Admin Akademik. Draf yang belum dikirim tidak ikut.</p>
      </div>
    </section>
    {error&&<div className="admin-inline-notice" role="alert">{error}</div>}
    <section className="admin-panel admin-counselor-filters">
      <label>Bulan laporan
        <input type="month" value={month} disabled={loading}
          onChange={event=>event.target.value&&changeFilters({month:event.target.value})}/>
      </label>
      <label>Status
        <select value={status} disabled={loading}
          onChange={event=>changeFilters({status:event.target.value})}>
          <option value="all">Semua yang Pernah Dikirim</option>
          <option value="submitted">Terkirim · Masuk Draf Laporan</option>
          <option value="verified">Terverifikasi (Arsip Lama)</option>
          <option value="revision_requested">Perlu Revisi (Riwayat)</option>
        </select>
      </label>
      <button type="button" className="admin-primary-btn" disabled={loading}
        onClick={()=>setRefreshKey(key=>key+1)}>Muat Ulang</button>
    </section>
    <div className="admin-counselor-layout">
      <section className="admin-panel">
        <h2>Daftar Laporan</h2>
        {loading?<p role="status">Memuat laporan...</p>:reports.length===0
          ?<p>Belum ada laporan untuk filter ini.</p>
          :<div className="admin-counselor-list">
            {reports.map(report=><button key={report.id} type="button"
              className={selectedId===report.id?'selected':''}
              onClick={()=>setSelectedId(report.id)}>
              <strong>{report.studentName}</strong>
              <small>{report.studentLevel} · {report.studentCode} · Konselor: {report.counselorName}</small>
              <span>{STATUS[report.status]||report.status}</span>
            </button>)}
          </div>}
        <div className="admin-counselor-pagination">
          <button type="button" disabled={page===1||loading}
            onClick={()=>{setSelectedId('');setPage(p=>p-1);}}>Sebelumnya</button>
          <span>Halaman {page}</span>
          <button type="button" disabled={!hasMore||loading}
            onClick={()=>{setSelectedId('');setPage(p=>p+1);}}>Berikutnya</button>
        </div>
      </section>
      <section className="admin-panel admin-counselor-detail" aria-label="Detail laporan konselor">
        {!selected?<p>Pilih laporan untuk melihat isinya.</p>:<>
          <h2>{selected.studentName}</h2>
          <p>{selected.studentLevel} · {selected.studentCode} · {selected.month}</p>
          <p><strong>Konselor:</strong> {selected.counselorName}</p>
          <p><strong>Status:</strong> {STATUS[selected.status]||selected.status}</p>
          <h3>Deskripsi Perilaku</h3>
          <div className="admin-counselor-note">{selected.behaviorDescription}</div>
          <h3>Langkah yang Perlu Diambil</h3>
          <div className="admin-counselor-note">{selected.followUpPlan}</div>
          {selected.revisionNote&&<>
            <h3>Alasan Revisi Sebelumnya</h3>
            <div className="admin-counselor-note">{selected.revisionNote}</div>
          </>}
          {['submitted','verified'].includes(selected.status)
            ?<p role="status">Catatan ini termasuk dalam draf laporan orang tua untuk bulan tersebut. Penerbitan laporan tetap terpisah.</p>
            :<p role="status">Riwayat ini belum termasuk dalam draf laporan saat ini.</p>}
        </>}
      </section>
    </div>
  </div>;
}
