import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fetchDraftArchiveFile, saveDraftArchiveFile } from './draftArchiveDownload.js';
import {
  createArchiveSelectionGuard, assertScopedDraftArchive, assertScopedDraftArchives,
  appendArchiveHistoryPage,
} from './archiveSelectionGuard.js';
import {assertCounselorCurrencyResult,counselorCurrencyLabel,
  requiresHistoricalArchiveWarning} from './archiveCounselorCurrency.js';
import './draftArchives.css';

async function api(path,options={}) {
  const res=await fetch('/api/admin/report-draft-archives'+path,{
    cache:'no-store',credentials:'same-origin',...options,
  });
  const data=await res.json().catch(()=>({}));
  if(!res.ok||data.success!==true) {
    const e=new Error(data.message||'Arsip draf belum dapat diproses.');
    e.status=res.status;
    e.code=data.error?.code||'REQUEST_FAILED';
    throw e;
  }
  return data;
}

export default function DraftArchivesPanel({studentId,month,onSessionExpired}) {
  const [items,setItems]=useState([]);
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [downloading,setDownloading]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [reload,setReload]=useState(0);
  const [nextCursor,setNextCursor]=useState(null);
  const [hasMore,setHasMore]=useState(false);
  const [historyLoading,setHistoryLoading]=useState(false);
  const [checkingVersion,setCheckingVersion]=useState('');
  const [versionChecks,setVersionChecks]=useState({});
  const selectionRef=useRef(null);
  if(!selectionRef.current)selectionRef.current=createArchiveSelectionGuard();
  const createTask=useRef(null);
  const downloadTask=useRef(null);
  const historyTask=useRef(null);
  const versionTask=useRef(null);

  // Sync before paint, not after a network response. A→B→A creates a new
  // generation, so an ignored AbortSignal cannot restore an older A result.
  useLayoutEffect(()=>{
    if(selectionRef.current.select(studentId,month)){
      createTask.current?.abort();createTask.current=null;
      downloadTask.current?.abort();downloadTask.current=null;
      historyTask.current?.abort();historyTask.current=null;
      versionTask.current?.abort();versionTask.current=null;
      setVersionChecks({});setCheckingVersion('');
      setItems([]);setLoading(false);setBusy(false);setDownloading('');
      setHasMore(false);setNextCursor(null);setHistoryLoading(false);
      setError('');setMessage('');
    }
    // Also cancel on unmount. An earlier selection's POST may already have
    // reached the server, but its response must never update or save a file
    // in an inactive browser page.
    return ()=>{
      createTask.current?.abort();createTask.current=null;
      downloadTask.current?.abort();downloadTask.current=null;
      historyTask.current?.abort();historyTask.current=null;
      versionTask.current?.abort();versionTask.current=null;
    };
  },[studentId,month]);

  useEffect(()=>{
    const ticket=selectionRef.current.ticket();
    historyTask.current?.abort();historyTask.current=null;
    setHistoryLoading(false);setNextCursor(null);setHasMore(false);
    setVersionChecks({});setCheckingVersion('');
    if(!studentId||!month){
      setItems([]);setLoading(false);
      return;
    }
    const ctrl=new AbortController();
    const active=()=>!ctrl.signal.aborted && selectionRef.current.current(ticket);
    setLoading(true);setError('');setItems([]);
    api('?'+new URLSearchParams({studentId,month}),{signal:ctrl.signal})
      .then(data=>{
        if(!active())return;
        const page=assertScopedDraftArchives(data.archives,studentId,month);
        if(typeof data.hasMore!=='boolean'
          ||(data.hasMore && (page.length!==20||typeof data.nextCursor!=='string'||!data.nextCursor))
          ||(!data.hasMore&&data.nextCursor!==null))
          throw new Error('Status halaman riwayat arsip tidak valid. Muat ulang.');
        setItems(page);
        setHasMore(data.hasMore);
        setNextCursor(data.nextCursor);
      })
      .catch(e=>{
        if(!active()||e?.name==='AbortError')return;
        if(e?.status===401)onSessionExpired?.(e);
        else setError(e.message||'Daftar arsip belum dapat dimuat.');
      }).finally(()=>{if(active())setLoading(false);});
    return ()=>ctrl.abort();
  },[studentId,month,reload,onSessionExpired]);

  async function loadOlderArchives(){
    if(!hasMore||!nextCursor||historyTask.current||createTask.current
      ||downloadTask.current||busy||loading||downloading||!studentId||!month)return;
    const ticket=selectionRef.current.ticket();
    const ctrl=new AbortController();
    historyTask.current=ctrl;
    const active=()=>!ctrl.signal.aborted&&selectionRef.current.current(ticket);
    setHistoryLoading(true);setError('');
    try{
      const query=new URLSearchParams({studentId,month,cursor:nextCursor});
      const data=await api('?'+query,{signal:ctrl.signal});
      if(!active())return;
      const page=assertScopedDraftArchives(data.archives,studentId,month);
      if(typeof data.hasMore!=='boolean'
        ||(data.hasMore&&(page.length!==20||typeof data.nextCursor!=='string'||!data.nextCursor
          ||data.nextCursor===nextCursor))
        ||(!data.hasMore&&data.nextCursor!==null)
        ||(data.hasMore&&page.length===0))
        throw new Error('Halaman berikutnya tidak valid. Muat ulang daftar.');
      const merged=appendArchiveHistoryPage(items,page,studentId,month);
      setItems(merged);
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);
    }catch(e){
      if(!active()||e?.name==='AbortError')return;
      if(e?.status===401){onSessionExpired?.(e);return;}
      setError(e?.message||'Arsip sebelumnya belum dapat dimuat.');
    }finally{
      if(historyTask.current===ctrl){
        historyTask.current=null;
        if(active())setHistoryLoading(false);
      }
    }
  }

  async function createSnapshot() {
    if(createTask.current||downloadTask.current||historyTask.current||busy||loading||!studentId||!month)return;
    if(!window.confirm('Simpan snapshot draf saat ini? Arsip tidak dapat diedit dan bukan laporan resmi.'))return;
    const ticket=selectionRef.current.ticket();
    if(!selectionRef.current.current(ticket))return;
    const ctrl=new AbortController();
    createTask.current=ctrl;
    const active=()=>!ctrl.signal.aborted&&selectionRef.current.current(ticket);
    setBusy(true);setError('');setMessage('');
    try{
      const result=await api('',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({studentId,month}),signal:ctrl.signal,
      });
      if(!active())return;
      const archive=assertScopedDraftArchive(result.archive,studentId,month);
      setMessage(archive.reused===true
        ? 'Snapshot identik sudah ada untuk '+month+'; arsip lama digunakan. Hash: '+archive.hash.slice(0,12)+'...'
        : 'Snapshot draf baru tersimpan untuk '+month+'. Hash: '+archive.hash.slice(0,12)+'...');
      setReload(value=>value+1);
    }catch(e){
      if(!active()||e?.name==='AbortError')return;
      if(e?.status===401){onSessionExpired?.(e);return;}
      setError(e?.message||'Snapshot draf tidak dapat disimpan.');
    }finally{
      if(createTask.current===ctrl){
        createTask.current=null;
        if(active())setBusy(false);
      }
    }
  }
  async function checkVersion(item){
    if(createTask.current||downloadTask.current||historyTask.current
      ||versionTask.current||busy||loading||downloading||!studentId||!month)return;
    const ticket=selectionRef.current.ticket();
    try{assertScopedDraftArchive(item,studentId,month);}
    catch(e){if(selectionRef.current.current(ticket))setError(e.message);return;}
    const ctrl=new AbortController();versionTask.current=ctrl;
    const active=()=>!ctrl.signal.aborted&&selectionRef.current.current(ticket);
    setCheckingVersion(item.id);setError('');
    try{
      const data=await api('/'+encodeURIComponent(item.id)+'?checkFreshness=1',
        {signal:ctrl.signal});
      if(!active())return;
      const currency=assertCounselorCurrencyResult(data,item,studentId,month);
      setVersionChecks(previous=>({...previous,[item.id]:currency}));
    }catch(e){
      if(!active()||e?.name==='AbortError')return;
      if(e?.status===401){onSessionExpired?.(e);return;}
      setVersionChecks(previous=>{const next={...previous};delete next[item.id];return next;});
      setError(e.message||'Versi konselor belum dapat diverifikasi.');
    }finally{
      if(versionTask.current===ctrl){versionTask.current=null;if(active())setCheckingVersion('');}
    }
  }
  async function downloadSnapshot(item,format) {
    if(createTask.current||downloadTask.current||historyTask.current||versionTask.current
      ||busy||loading||downloading||!studentId||!month)return;
    const ticket=selectionRef.current.ticket();
    try{assertScopedDraftArchive(item,studentId,month);}
    catch(e){if(selectionRef.current.current(ticket))setError(e.message);return;}
    const ctrl=new AbortController();
    downloadTask.current=ctrl;
    const key=item.id+':'+format;
    const active=()=>!ctrl.signal.aborted&&selectionRef.current.current(ticket);
    setDownloading(key);setError('');setMessage('');
    try{
      // Recheck immediately before EVERY download: a previously displayed
      // version may have been withdrawn since the last manual check.
      const check=await api('/'+encodeURIComponent(item.id)+'?checkFreshness=1',
        {signal:ctrl.signal});
      if(!active())return;
      const currency=assertCounselorCurrencyResult(check,item,studentId,month);
      setVersionChecks(previous=>({...previous,[item.id]:currency}));
      if(requiresHistoricalArchiveWarning(currency)
        &&!window.confirm(counselorCurrencyLabel(currency)
          +'\n\nIni hanya unduhan arsip DRAF INTERNAL untuk riwayat, bukan laporan terkini. Tetap unduh?'))return;
      const file=await fetchDraftArchiveFile({
        archiveId:item.id,month,format,signal:ctrl.signal,
      });
      if(!active())return;
      saveDraftArchiveFile(file);
      setMessage('Unduhan '+format.toUpperCase()+' DRAF dimulai. Periksa folder unduhan browser.');
    }catch(e){
      if(!active()||e?.name==='AbortError')return;
      if(e?.status===401){onSessionExpired?.(e);return;}
      setError(e?.message||'Unduhan draf gagal. Coba lagi.');
    }finally{
      if(downloadTask.current===ctrl){
        downloadTask.current=null;
        if(active())setDownloading('');
      }
    }
  }
  return <section className="admin-panel report-draft-panel">
    <h2>Arsip Draf &amp; Ekspor Internal</h2>
    <p>Arsip ini menyimpan isi laporan apa adanya saat dibuat. Setiap unduhan berstatus <strong>DRAF INTERNAL - TIDAK UNTUK ORANG TUA</strong>. Belum ada penerbitan resmi. Versi konselor bisa berubah setelah snapshot; periksa versi terbaru sebelum memakai riwayat.</p>
    {error&&<div className="admin-form-error" role="alert">{error}</div>}
    {message&&<div className="admin-success-notice" role="status">{message}</div>}
    <button type="button" className="admin-primary-btn" disabled={busy||loading||historyLoading||Boolean(downloading)||!studentId}
      onClick={createSnapshot}>{busy?'Menyimpan...':'Simpan Snapshot Draf'}</button>
    {loading&&<p role="status">Memuat arsip draf...</p>}
    {!loading&&items.length===0&&<p>Belum ada snapshot draf untuk bulan ini.</p>}
    <div className="report-draft-list">
      {items.map(item=><div key={item.id} className="report-draft-entry">
        <div>
          <strong>Draf {new Date(item.createdAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})}</strong>
          <small>SHA-256: {item.hash.slice(0,16)}... · Tidak dapat diubah</small>
          <p role={versionChecks[item.id]&&requiresHistoricalArchiveWarning(versionChecks[item.id])?'alert':'status'}>
            {counselorCurrencyLabel(versionChecks[item.id])}
          </p>
        </div>
        <div className="report-draft-links">
          <button type="button" disabled={busy||loading||historyLoading||Boolean(downloading)||Boolean(checkingVersion)}
            onClick={()=>checkVersion(item)}>
            {checkingVersion===item.id?'Memeriksa Versi...':'Periksa Versi Konselor'}
          </button>
          <button type="button" disabled={busy||loading||historyLoading||Boolean(downloading)||Boolean(checkingVersion)}
            aria-busy={downloading===item.id+':pdf'}
            onClick={()=>downloadSnapshot(item,'pdf')}>
            {downloading===item.id+':pdf'?'Mengunduh PDF...':'Unduh PDF Draf'}
          </button>
          <button type="button" disabled={busy||loading||historyLoading||Boolean(downloading)||Boolean(checkingVersion)}
            aria-busy={downloading===item.id+':xlsx'}
            onClick={()=>downloadSnapshot(item,'xlsx')}>
            {downloading===item.id+':xlsx'?'Mengunduh Excel...':'Unduh Excel Draf'}
          </button>
        </div>
      </div>)}
    </div>
    {hasMore&&<button type="button" className="admin-primary-btn"
      disabled={busy||loading||historyLoading||Boolean(downloading)}
      aria-busy={historyLoading} onClick={loadOlderArchives}>
      {historyLoading?'Memuat arsip sebelumnya...':'Muat Arsip Sebelumnya'}
    </button>}
    <p className="report-draft-disclaimer">Penerbitan resmi, nomor dokumen, tanda tangan, dan pengiriman kepada orang tua tetap dinonaktifkan sampai aturan akademik dan audit pengesahan disetujui.</p>
  </section>;
}
