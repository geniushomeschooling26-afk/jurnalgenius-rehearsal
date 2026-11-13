import crypto from 'node:crypto';
import { supabaseRest } from './supabase.js';
import { assertMonth, assertStudentId, AcademicDataError } from './adminAcademicData.js';
import { getMonthlyStudentPreview } from './studentMonthlyPreview.js';
import {assertCounselorSourceMatchesPreview} from './counselorArchivePreflight.js';
import {assertPreviewSourcesUnchanged} from './reportSourceStability.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
function assertArchiveMetadata(row,{studentId,month,hash,id}={}) {
  if(!row||!UUID.test(String(row.id||''))
    ||!UUID.test(String(row.student_id||''))
    ||row.status!=='draft'
    ||!SHA.test(String(row.snapshot_hash||''))
    ||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(String(row.report_month||''))
    ||typeof row.created_at!=='string'||!Number.isFinite(Date.parse(row.created_at))
    ||(studentId && row.student_id!==studentId)
    ||(month && row.report_month!==month+'-01')
    ||(hash && row.snapshot_hash!==hash)
    ||(id && row.id!==id))
    throw new AcademicDataError('DRAFT_ARCHIVE_SCOPE_MISMATCH',
      'Arsip yang diterima tidak sesuai siswa atau periode yang diminta. Data diblokir.',409);
  return row;
}
function canonical(value) {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object')
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export function snapshotDigest(snapshot) {
  return crypto.createHash('sha256').update(canonical(snapshot)).digest('hex');
}
function notFound(){
  throw new AcademicDataError('DRAFT_ARCHIVE_NOT_FOUND','Arsip draf tidak ditemukan.',404);
}
async function readRows(path) {
  const r=await supabaseRest(path,{method:'GET',timeoutMs:10000});
  if(!r.ok)throw new Error('DRAFT_ARCHIVE_READ_FAILED_'+r.status);
  const data=await r.json();
  if(!Array.isArray(data))throw new Error('DRAFT_ARCHIVE_ROWS_INVALID');
  return data;
}
function meta(row) {
  return {
    id:row.id,studentId:row.student_id,month:String(row.report_month).slice(0,7),
    status:'draft',hash:row.snapshot_hash,createdAt:row.created_at,
  };
}
// Reconciliation reads *the stored snapshot* before treating a duplicate or
// ambiguous HTTP failure as success. Metadata alone can never verify an
// immutable archive's original content.
async function findEquivalentDraftArchive(id,month,hash) {
  const path='student_report_draft_archives?student_id=eq.'+id+
    '&report_month=eq.'+month+'-01&snapshot_hash=eq.'+hash+
    '&select='+encodeURIComponent('id,student_id,report_month,snapshot_hash,status,created_at,snapshot_data')+
    '&limit=2';
  const rows=await readRows(path);
  if(rows.length>1)throw new AcademicDataError('DRAFT_ARCHIVE_INTEGRITY_ERROR',
    'Arsip identik berjumlah lebih dari satu. Penyimpanan diblokir.',409);
  if(!rows.length)return null;
  const row=assertArchiveMetadata(rows[0],{studentId:id,month,hash});
  if(row.snapshot_data?.reportType!=='internal_preview'
    ||row.snapshot_data?.finalized!==false
    ||row.snapshot_data?.issuable!==false
    ||row.snapshot_data?.activityTruncated!==false
    ||row.snapshot_data?.student?.id!==id
    ||row.snapshot_data?.month!==month
    ||!Array.isArray(row.snapshot_data?.activities)
    ||!row.snapshot_data?.journalEntryCounts
    ||typeof row.snapshot_data.journalEntryCounts!=='object'
    ||Array.isArray(row.snapshot_data.journalEntryCounts)
    ||snapshotDigest(row.snapshot_data)!==hash)
    throw new AcademicDataError('DRAFT_ARCHIVE_INTEGRITY_ERROR',
      'Isi arsip tersimpan tidak cocok dengan checksum. Penyimpanan diblokir.',409);
  return meta(row);
}

export async function createReportDraftArchive(studentId,month) {
  const id=assertStudentId(studentId), m=assertMonth(month);
  const preview=await getMonthlyStudentPreview(id,m);
  if(!preview)throw new AcademicDataError('STUDENT_NOT_FOUND','Siswa tidak ditemukan.',404);
  if(preview.activityTruncated)throw new AcademicDataError('REPORT_TRUNCATED','Data jurnal terpotong; tidak bisa disimpan menjadi arsip.',409);
  if(preview.reportType!=='internal_preview'||preview.finalized||preview.issuable)
    throw new Error('INVALID_REPORT_SNAPSHOT_STATE');
  // M-057: detect changes across student, academic profile, monthly grades,
  // journal attendance/activities and completeness before archiving.
  const secondPreview=await getMonthlyStudentPreview(id,m);
  assertPreviewSourcesUnchanged(preview,secondPreview,id,m);
  // Recheck counselor status last; double-read does NOT close the HTTP race.
  await assertCounselorSourceMatchesPreview(preview);
  const hash=snapshotDigest(preview);
  const path='student_report_draft_archives?on_conflict=student_id,report_month,snapshot_hash&select='+
    encodeURIComponent('id,student_id,report_month,snapshot_hash,status,created_at');
  const options={
    method:'POST',
    headers:{'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates,return=representation'},
    body:JSON.stringify({student_id:id,report_month:m+'-01',snapshot_hash:hash,
      snapshot_data:preview,status:'draft'}),timeoutMs:15000,
  };
  let response;
  try {
    response=await supabaseRest(path,options);
  } catch(writeError) {
    // The insert may have committed but its HTTP acknowledgement was lost.
    // A matching stored digest + full snapshot is proof of an idempotent retry.
    let existing;
    try{existing=await findEquivalentDraftArchive(id,m,hash);}
    catch(readError){
      if(readError instanceof AcademicDataError)throw readError;
      throw writeError;
    }
    if(existing)return {...existing,reused:true};
    throw writeError;
  }
  if(!response.ok){
    if(response.status>=500) {
      let existing=null;
      try{existing=await findEquivalentDraftArchive(id,m,hash);}
      catch(readError){
        if(readError instanceof AcademicDataError)throw readError;
      }
      if(existing)return {...existing,reused:true};
    }
    throw new Error('DRAFT_ARCHIVE_CREATE_'+response.status);
  }
  let inserted;
  try{inserted=await response.json();}
  catch(parseError){
    const existing=await findEquivalentDraftArchive(id,m,hash);
    if(existing)return {...existing,reused:true};
    throw parseError;
  }
  if(!Array.isArray(inserted)||inserted.length>1)
    throw new Error('DRAFT_ARCHIVE_INSERT_RESPONSE_INVALID');
  if(inserted.length){
    const row=assertArchiveMetadata(inserted[0],{studentId:id,month:m,hash});
    return {...meta(row),reused:false};
  }
  // ON CONFLICT DO NOTHING returns [] when a matching archive is already in
  // the append-only table. Confirm actual stored bytes and reuse its UUID.
  const existing=await findEquivalentDraftArchive(id,m,hash);
  if(!existing)throw new Error('DRAFT_ARCHIVE_SAVE_EMPTY');
  return {...existing,reused:true};
}
// Keyset pagination over immutable history. A total order includes UUID
// tie-breaker: identical created_at timestamps are common in batched inserts.
export const DRAFT_HISTORY_PAGE_SIZE=20;
const TIMESTAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
function timestampMicros(value){
  // Date.parse loses fractional microseconds (and can mistake a tied
  // millisecond for an out-of-order archive). Preserve PostgreSQL's six digits.
  const raw=String(value||'');
  const millis=Date.parse(raw);
  if(!TIMESTAMP.test(raw)||!Number.isFinite(millis))
    throw new AcademicDataError('DRAFT_ARCHIVE_ORDER_INVALID',
      'Timestamp arsip tidak valid.',409);
  const fraction=raw.match(/\.(\d{1,6})(?:Z|[+-]\d{2}:\d{2})$/)?.[1]||'';
  const micros=fraction.padEnd(6,'0').slice(3,6);
  return BigInt(millis)*1000n+BigInt(micros||0);
}
function compareArchiveOrder(a,b){
  const left=timestampMicros(a.created_at),right=timestampMicros(b.created_at);
  if(left!==right)return left>right?1:-1;
  return a.id>b.id?1:a.id<b.id?-1:0;
}

function historyCursor(row,studentId,month){
  return Buffer.from(JSON.stringify({
    v:1,studentId,month,createdAt:row.created_at,id:row.id,
  }),'utf8').toString('base64url');
}
function parseHistoryCursor(raw,studentId,month){
  if(raw===undefined||raw===null||raw==='')return null;
  if(typeof raw!=='string'||raw.length>512||!/^[A-Za-z0-9_-]+$/.test(raw))
    throw new AcademicDataError('DRAFT_HISTORY_CURSOR_INVALID',
      'Penanda halaman arsip tidak valid. Muat ulang daftar.',422);
  try{
    const parsed=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));
    if(parsed?.v!==1||parsed.studentId!==studentId||parsed.month!==month
      ||!UUID.test(String(parsed.id||''))||!TIMESTAMP.test(String(parsed.createdAt||''))
      ||!Number.isFinite(Date.parse(parsed.createdAt))
      ||Object.keys(parsed).sort().join(',')!=='createdAt,id,month,studentId,v')
      throw new Error('HISTORY_CURSOR_SCOPE_INVALID');
    return parsed;
  }catch{
    throw new AcademicDataError('DRAFT_HISTORY_CURSOR_INVALID',
      'Penanda halaman arsip tidak valid. Muat ulang daftar.',422);
  }
}
export function buildDraftHistoryQuery(studentId,month,cursor){
  const id=assertStudentId(studentId),m=assertMonth(month);
  const current=parseHistoryCursor(cursor,id,m);
  const columns='id,student_id,report_month,snapshot_hash,status,created_at';
  const params=new URLSearchParams({
    student_id:'eq.'+id,report_month:'eq.'+m+'-01',
    select:columns,order:'created_at.desc,id.desc',
    limit:String(DRAFT_HISTORY_PAGE_SIZE+1),
  });
  if(current)params.set('or','(created_at.lt."'+current.createdAt+
    '",and(created_at.eq."'+current.createdAt+'",id.lt.'+current.id+'))');
  return 'student_report_draft_archives?'+params.toString();
}
export function formatDraftHistoryPage(rows,studentId,month){
  const id=assertStudentId(studentId),m=assertMonth(month);
  if(!Array.isArray(rows)||rows.length>DRAFT_HISTORY_PAGE_SIZE+1)
    throw new AcademicDataError('DRAFT_ARCHIVE_LIST_INVALID',
      'Daftar arsip melebihi ukuran halaman yang diizinkan.',409);
  let previous=null;
  const seenIds=new Set(),seenHashes=new Set();
  for(const row of rows){
    assertArchiveMetadata(row,{studentId:id,month:m});
    if(seenIds.has(row.id)||seenHashes.has(row.snapshot_hash))
      throw new AcademicDataError('DRAFT_ARCHIVE_DUPLICATE',
        'Daftar arsip berisi snapshot ganda.',409);
    seenIds.add(row.id);seenHashes.add(row.snapshot_hash);
    if(previous&&compareArchiveOrder(row,previous)>=0)
      throw new AcademicDataError('DRAFT_ARCHIVE_ORDER_INVALID',
        'Urutan daftar arsip tidak konsisten.',409);
    previous=row;
  }
  const hasMore=rows.length>DRAFT_HISTORY_PAGE_SIZE;
  const subset=rows.slice(0,DRAFT_HISTORY_PAGE_SIZE);
  return {archives:subset.map(meta),hasMore,
    nextCursor:hasMore?historyCursor(subset[subset.length-1],id,m):null};
}
export async function listReportDraftArchivePage(studentId,month,cursor){
  const query=buildDraftHistoryQuery(studentId,month,cursor);
  const rows=await readRows(query);
  const result=formatDraftHistoryPage(rows,studentId,month);
  // If the source ignored a keyset filter, refuse returning a repeated page.
  const boundary=parseHistoryCursor(cursor,studentId,month);
  if(boundary&&rows.some(row=>compareArchiveOrder(row,{id:boundary.id,
    created_at:boundary.createdAt})>=0))
    throw new AcademicDataError('DRAFT_ARCHIVE_ORDER_INVALID',
      'Respons arsip tidak menerapkan batas halaman.',409);
  return result;
}
// Preserve legacy internal consumers that only need the first history page.
export async function listReportDraftArchives(studentId,month){
  return (await listReportDraftArchivePage(studentId,month)).archives;
}
export async function getReportDraftArchive(rawId) {
  const id=String(rawId||'');
  if(!UUID.test(id))throw new AcademicDataError('ARCHIVE_ID_INVALID','ID arsip tidak valid.');
  const rows=await readRows('student_report_draft_archives?id=eq.'+id+
    '&select='+encodeURIComponent('id,student_id,report_month,snapshot_hash,status,created_at,snapshot_data')+'&limit=1');
  const row=rows[0];
  if(!row)notFound();
  assertArchiveMetadata(row,{id});
  if(row.status!=='draft'||row.snapshot_data?.reportType!=='internal_preview'
    ||row.snapshot_data?.finalized!==false||row.snapshot_data?.issuable!==false
    ||row.snapshot_data?.activityTruncated!==false
    ||!Array.isArray(row.snapshot_data?.activities)
    ||!row.snapshot_data?.journalEntryCounts
    ||typeof row.snapshot_data.journalEntryCounts!=='object'
    ||Array.isArray(row.snapshot_data.journalEntryCounts)
    ||row.student_id!==row.snapshot_data?.student?.id
    ||String(row.report_month).slice(0,7)!==row.snapshot_data?.month
    ||snapshotDigest(row.snapshot_data)!==row.snapshot_hash) {
    throw new Error('DRAFT_ARCHIVE_INTEGRITY_ERROR');
  }
  return { ...meta(row), snapshot:row.snapshot_data };
}
