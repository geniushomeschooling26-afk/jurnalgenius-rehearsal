import {supabaseRest} from './supabase.js';
import {assertStudentId,assertMonth} from './adminAcademicData.js';

// M-055: READ-ONLY counselor version check for immutable internal archives.
// NO PII/notes are returned: only source version and freshness classification.
// "current" refers ONLY to the counselor component, never all report fields.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES=new Set(['draft','submitted','revision_requested','verified']);
const INCLUDED=new Set(['submitted','verified']);
export class CounselorArchiveFreshnessError extends Error {
  constructor(){super('M055_COUNSELOR_ARCHIVE_FRESHNESS_UNAVAILABLE');
    this.name='CounselorArchiveFreshnessError';}
}
function unavailable(){throw new CounselorArchiveFreshnessError();}
function validated(snapshot){
  const c=snapshot?.counselor;
  if(c===null||c===undefined)return {hasCounselor:false,reportId:null,version:null};
  if(typeof c!=='object'||Array.isArray(c)||!INCLUDED.has(c.status))unavailable();
  // Historical archives predating the version field cannot be certified
  // current; report their state as unknown rather than assuming freshness.
  return {hasCounselor:true,
    reportId:UUID.test(c.id)?c.id:null,
    version:Number.isSafeInteger(c.version)&&c.version>=1?c.version:null,
  };
}
export function assessCounselorArchiveFreshness(snapshot,currentRow){
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))unavailable();
  const saved=validated(snapshot);
  if(currentRow!==null&&currentRow!==undefined){
    if(typeof currentRow!=='object'||Array.isArray(currentRow)
      ||!UUID.test(String(currentRow.id||''))
      ||!STATUSES.has(currentRow.status)
      ||!Number.isSafeInteger(currentRow.version)||currentRow.version<1)unavailable();
  }
  const curr=currentRow||null;
  let state;
  if(curr && !INCLUDED.has(curr.status))state='withdrawn';
  else if(!curr)state=saved.hasCounselor?'source_missing':'no_report';
  else if(!saved.hasCounselor)state='outdated';
  else if(!saved.reportId||saved.version===null)state='unknown';
  else if(saved.reportId!==curr.id||saved.version!==curr.version)state='outdated';
  else state='current';
  return Object.freeze({
    state,
    archivedVersion:saved.version,
    currentVersion:curr?.version??null,
    currentStatus:curr?.status??null,
  });
}
export function buildCounselorFreshnessQuery(studentId,month){
  const id=assertStudentId(studentId),m=assertMonth(month);
  const params=new URLSearchParams({
    student_id:'eq.'+id,report_month:'eq.'+m+'-01',
    select:'id,student_id,report_month,status,version',
    limit:'2',
  });
  return 'counselor_reports?'+params;
}
export async function checkCounselorArchiveFreshness(archive,{rest=supabaseRest}={}){
  if(!archive||typeof archive!=='object'||!archive.snapshot
    ||!UUID.test(String(archive.id||''))
    ||archive.status!=='draft'
    ||archive.snapshot?.reportType!=='internal_preview'
    ||archive.snapshot.finalized!==false||archive.snapshot.issuable!==false
    ||archive.snapshot.student?.id!==archive.studentId
    ||archive.snapshot.month!==archive.month)unavailable();
  const id=assertStudentId(archive.studentId),month=assertMonth(archive.month);
  let rows;
  try{
    const response=await rest(buildCounselorFreshnessQuery(id,month),{
      method:'GET',timeoutMs:10000,
    });
    if(!response?.ok||response.status!==200)unavailable();
    rows=await response.json();
  }catch{unavailable();}
  if(!Array.isArray(rows)||rows.length>1)unavailable();
  const row=rows[0]||null;
  // Enforce all fields of the authoritative DB row, not just PostgREST
  // query parameters: a broken fixture or injected response must fail closed.
  if(row &&(row.student_id!==id||row.report_month!==month+'-01'))
    unavailable();
  return assessCounselorArchiveFreshness(archive.snapshot,row);
}

// M-056 verified read can be used for a pre-save check.
