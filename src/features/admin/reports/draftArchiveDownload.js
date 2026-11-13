// Browser-side export for immutable internal snapshots.
// Unlike <a href>, fetch lets the admin see 401/404/409/429/503 errors and
// refuses HTML/JSON login or error pages masquerading as a successful download.
// Never pass user-provided filenames or any data to third-party destinations.

const MIME={
  pdf:'application/pdf',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH=/^\d{4}-(0[1-9]|1[0-2])$/;

function exportError(status,code,message){
  const result=new Error(message);
  result.status=status;
  result.code=code;
  return result;
}

function defaultMessage(status,code){
  if(status===401)return 'Sesi Admin Akademik telah berakhir. Silakan login kembali.';
  if(status===403)return 'Akses ekspor draf ditolak. Periksa hak akses akun.';
  if(status===404)return 'Arsip draf tidak ditemukan. Muat ulang daftar arsip.';
  if(status===409||code==='DRAFT_ARCHIVE_INTEGRITY_ERROR')
    return 'Integritas arsip tidak valid. Unduhan diblokir; hubungi admin akademik.';
  if(status===429)return 'Terlalu banyak permintaan unduh. Coba lagi nanti.';
  if(status===503)return 'Layanan arsip sementara tidak tersedia. Coba lagi nanti.';
  return 'Unduhan draf gagal. Coba lagi atau hubungi admin akademik.';
}

function signatureMatches(bytes,format){
  if(format==='pdf')return bytes.length>=5
    &&bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70&&bytes[4]===45;
  return bytes.length>=4 &&bytes[0]===80&&bytes[1]===75
    &&bytes[2]===3&&bytes[3]===4;
}

function rejectAbortedDownload(signal){
  // A response body can still resolve after AbortController.abort() if a
  // custom fetch implementation or browser cache ignores cancellation.
  if(signal?.aborted){
    const error=new Error('Unduhan dibatalkan karena pilihan arsip berubah.');
    error.name='AbortError';
    throw error;
  }
}

export async function fetchDraftArchiveFile({archiveId,month,format,signal,fetchImpl=fetch}){
  if(!UUID.test(String(archiveId||''))||!MONTH.test(String(month||''))||!MIME[format])
    throw exportError(422,'DOWNLOAD_PARAMETERS_INVALID','Pilihan arsip atau format unduhan tidak valid.');
  rejectAbortedDownload(signal);
  const path='/api/admin/report-draft-archives/'+encodeURIComponent(archiveId)
    +'/export?format='+format;
  let response;
  try{
    response=await fetchImpl(path,{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:MIME[format]},signal,
    });
  }catch(error){
    if(error?.name==='AbortError')throw error;
    throw exportError(0,'DOWNLOAD_NETWORK_ERROR',
      'Koneksi terputus saat mengunduh draf. Periksa jaringan lalu coba lagi.');
  }
  rejectAbortedDownload(signal);
  if(!response.ok){
    let body=null;
    try{
      const ct=response.headers?.get('Content-Type')||'';
      if(ct.toLowerCase().includes('application/json'))body=await response.json();
    }catch{/* Never surface raw server internals. */}
    const code=String(body?.error?.code||'DOWNLOAD_HTTP_ERROR');
    throw exportError(response.status,code,defaultMessage(response.status,code));
  }
  const actual=String(response.headers?.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
  if(response.status!==200||actual!==MIME[format]){
    throw exportError(502,'DOWNLOAD_RESPONSE_INVALID',
      'Respons unduhan bukan dokumen '+format.toUpperCase()+' yang valid.');
  }
  const blob=await response.blob();
  rejectAbortedDownload(signal);
  if(!blob||blob.size<5)
    throw exportError(502,'DOWNLOAD_EMPTY','Dokumen unduhan kosong atau tidak lengkap.');
  const magic=new Uint8Array(await blob.slice(0,5).arrayBuffer());
  rejectAbortedDownload(signal);
  if(!signatureMatches(magic,format))
    throw exportError(502,'DOWNLOAD_SIGNATURE_INVALID',
      'Dokumen tidak sesuai dengan format yang dipilih. Unduhan dibatalkan.');
  // Construct a filename locally: never trust server headers or student names.
  const filename='JurnalGenius-DRAF-'+month+'-'+archiveId.slice(0,8)+'.'+format;
  return {blob,filename,format};
}

export function saveDraftArchiveFile({blob,filename}){
  const href=URL.createObjectURL(blob);
  try{
    const anchor=document.createElement('a');
    anchor.href=href;
    anchor.download=filename;
    anchor.style.display='none';
    document.body.append(anchor);
    try{anchor.click();}
    finally{anchor.remove();}
  }finally{
    // Safari/Firefox may still be starting the native save operation.
    setTimeout(()=>URL.revokeObjectURL(href),30_000);
  }
}
