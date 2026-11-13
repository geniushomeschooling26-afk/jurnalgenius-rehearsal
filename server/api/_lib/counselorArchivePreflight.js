import {supabaseRest} from './supabase.js';
import {assertStudentId,assertMonth,AcademicDataError} from './adminAcademicData.js';
import {buildCounselorFreshnessQuery} from './counselorArchiveFreshness.js';

const UUID=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const ALL=new Set(['draft','submitted','verified','revision_requested']);
const SENT=new Set(['submitted','verified']);
const retry=()=>new AcademicDataError('COUNSELOR_SOURCE_CHANGED',
  'Catatan konselor berubah saat draf disusun. Muat ulang lalu simpan snapshot baru.',409);
const down=()=>new AcademicDataError('COUNSELOR_SOURCE_UNAVAILABLE',
  'Versi konselor belum dapat dipastikan; penyimpanan diblokir.',503);

// M-056 live preflight: stops known stale previews before INSERT.
// It is NOT atomic with the following HTTP write; a CI-only database RPC
// separately demonstrates source-row locking required for full safety.
export async function assertCounselorSourceMatchesPreview(preview,{rest=supabaseRest}={}){
  if(!preview||preview.reportType!=='internal_preview'
    ||preview.finalized!==false||preview.issuable!==false)throw down();
  const studentId=assertStudentId(preview.student?.id);
  const month=assertMonth(preview.month);
  let rows;
  try{
    const response=await rest(buildCounselorFreshnessQuery(studentId,month),{
      method:'GET',timeoutMs:10000,
    });
    if(!response?.ok||response.status!==200)throw down();
    rows=await response.json();
  }catch{throw down();}
  if(!Array.isArray(rows)||rows.length>1)throw down();
  const current=rows[0]??null;
  if(current){
    if(current.student_id!==studentId||current.report_month!==month+'-01'
      ||!UUID.test(String(current.id||''))||!ALL.has(current.status)
      ||!Number.isSafeInteger(current.version)||current.version<1)throw down();
  }
  const archived=preview.counselor??null;
  if(archived&&(!SENT.has(archived.status)||!UUID.test(String(archived.id||''))
    ||!Number.isSafeInteger(archived.version)||archived.version<1))throw down();
  if(current&&SENT.has(current.status)){
    if(!archived||current.id!==archived.id||current.version!==archived.version)
      throw retry();
  }else if(archived)throw retry();
  return true;
}
