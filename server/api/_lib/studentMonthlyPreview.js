import { supabaseRest } from './supabase.js';
import { assertStudentId, assertMonth, getAcademicProfile, getMonthlyAttitude } from './adminAcademicData.js';
import {counselorReadyForParentDraft} from './counselorParentDraftPolicy.js';

// This is a PREVIEW contract, not an approved/issued parent report.
const MAX_ACTIVITY = 1000;
const PAGE_SIZE = 200;
const ATTENDANCE = ['Hadir', 'Sakit', 'Izin', 'Alpa'];
const ATTITUDES = ['kerajinan','kesopanan','kedisiplinan','tanggungJawab','toleransi','komunikasi'];

function single(value) {
  return Array.isArray(value) ? value[0] || null : value || null;
}
function monthBounds(month) {
  const [year, number] = month.split('-').map(Number);
  const next = number === 12 ? (year+1)+'-01-01'
    : year+'-'+String(number+1).padStart(2,'0')+'-01';
  return { start:month+'-01', next };
}
async function rows(path) {
  const response = await supabaseRest(path,{method:'GET',timeoutMs:15000});
  if (!response.ok) throw new Error('STUDENT_MONTHLY_PREVIEW_READ_'+response.status);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('STUDENT_MONTHLY_PREVIEW_INVALID_RESPONSE');
  return data;
}
async function getStudent(studentId) {
  const data = await rows('students?id=eq.'+encodeURIComponent(studentId)
    +'&select='+encodeURIComponent('id,code,name,level,category,is_active')+'&limit=1');
  return data[0] || null;
}
export function buildSubmittedCounselorQuery(studentId,month) {
  return 'counselor_reports?' + [
    'student_id=eq.'+encodeURIComponent(studentId),
    'report_month=eq.'+month+'-01',
    'status=in.(submitted,verified)',
    'select='+encodeURIComponent('id,behavior_description,follow_up_plan,status,version,verified_at'),
    'limit=1',
  ].join('&');
}
export function buildStudentActivitiesQuery(studentId,month,limit=200,offset=0) {
  const {start,next}=monthBounds(month);
  const select=[
    'id','student_id','attendance','attendance_note','score','academic_note','attitude_note',
    'journals!inner(id,journal_date,material,created_at,teachers(name),subjects(name))',
  ].join(',');
  return 'journal_students?' + [
    'student_id=eq.'+encodeURIComponent(studentId),
    'journals.journal_date=gte.'+start,
    'journals.journal_date=lt.'+next,
    'select='+encodeURIComponent(select),
    'order='+encodeURIComponent('id.asc'),
    'limit='+limit,
    'offset='+offset,
  ].join('&');
}

// Backward-compatible export for prior integrations; it now includes submitted.
export const buildVerifiedCounselorQuery=buildSubmittedCounselorQuery;
async function getSubmittedCounselor(studentId,month) {
  const data = await rows(buildSubmittedCounselorQuery(studentId,month));
  const entry=data[0];
  if(!counselorReadyForParentDraft(entry))return null;
  return {
    id:entry.id,
    behaviorDescription:entry.behavior_description||'',
    followUpPlan:entry.follow_up_plan||'',
    status:entry.status,version:entry.version,verifiedAt:entry.verified_at,
  };
}
async function getStudentActivities(studentId,month) {
  const activity=[];
  let offset=0;
  // Fetch one extra row to flag truncation rather than silently dropping activities.
  while(activity.length<=MAX_ACTIVITY) {
    const count=Math.min(PAGE_SIZE,MAX_ACTIVITY+1-activity.length);
    const query=buildStudentActivitiesQuery(studentId,month,count,offset);
    const batch=await rows(query);
    activity.push(...batch);
    if(batch.length<count) break;
    offset+=batch.length;
  }
  return { rows:activity.slice(0,MAX_ACTIVITY), truncated:activity.length>MAX_ACTIVITY };
}

export function buildMonthlyStudentPreview({student,month,profile,attitudes,counselor,activity}) {
  // Fail closed even when a caller supplies a synthetic or old snapshot.
  const includedCounselor=counselorReadyForParentDraft(counselor)?counselor:null;
  const entries=activity.rows.map(row=>{
    const journal=single(row.journals)||{};
    const teacher=single(journal.teachers)||{};
    const subject=single(journal.subjects)||{};
    return {
      journalId:journal.id||'',date:journal.journal_date||'',
      session:null, // No session ordinal exists in current journal database.
      subject:subject.name||'',
      teacher:teacher.name||'',
      material:journal.material||'',
      attendance:ATTENDANCE.includes(row.attendance)?row.attendance:'Tidak Diketahui',
      attendanceNote:row.attendance_note||'',
      score:row.score==null?null:Number(row.score),
      academicNote:row.academic_note||'',
      attitudeNote:row.attitude_note||'',
    };
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.subject.localeCompare(b.subject,'id'));

  const journalEntryCounts=Object.fromEntries(ATTENDANCE.map(key=>[
    key,entries.filter(row=>row.attendance===key).length,
  ]));
  const missing=[];
  if (!profile?.nis) missing.push('NIS belum diisi');
  if (!profile?.className) missing.push('Kelas belum diisi');
  if (!profile?.guardianName) missing.push('Nama orang tua/wali belum diisi');
  if (!profile?.program) missing.push('Program akademik belum diisi');
  if (!profile?.birthDate || !profile?.birthPlace) missing.push('Tempat/tanggal lahir belum lengkap');
  if (!profile?.guardianPhone || !profile?.guardianAddress) missing.push('Kontak/alamat wali belum lengkap');
  if (!includedCounselor) missing.push('Belum ada laporan konselor yang dikirim');
  if (!entries.length) missing.push('Belum ada catatan jurnal untuk siswa dan bulan ini');
  if (activity.truncated) missing.push('Catatan jurnal melampaui batas pratinjau; data terpotong');
  if (ATTITUDES.some(field=>!attitudes?.[field])) missing.push('Enam aspek sikap belum lengkap');
  const warnings=[
    'Pratinjau internal, BUKAN laporan final untuk orang tua.',
    'Kehadiran berikut dihitung per baris jurnal siswa, BUKAN jumlah sesi resmi; aturan kehadiran dalam sesi belum ditetapkan.',
    'Belum ada nomor sesi pada database jurnal. Skype/Independence juga tidak tercatat sebagai status absensi.',
    'Arti skala sikap A–D dan ketentuan tanda tangan belum disahkan. Nilai kosong tidak diisi otomatis.',
  ];
  return {
    reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:student.id,code:student.code,name:student.name,level:student.level,category:student.category,isActive:student.is_active},
    month,profile,attitudes,counselor:includedCounselor,
    activities:entries,activityTruncated:activity.truncated,
    journalEntryCounts,
    journalEntryCount:entries.length,
    missing,warnings,
  };
}

export async function getMonthlyStudentPreview(rawStudentId,rawMonth) {
  const studentId=assertStudentId(rawStudentId);
  const month=assertMonth(rawMonth);
  const student=await getStudent(studentId);
  if (!student) return null;
  const [profile,attitudes,counselor,activity]=await Promise.all([
    getAcademicProfile(studentId),
    getMonthlyAttitude(studentId,month),
    getSubmittedCounselor(studentId,month),
    getStudentActivities(studentId,month),
  ]);
  return buildMonthlyStudentPreview({student,month,profile,attitudes,counselor,activity});
}
