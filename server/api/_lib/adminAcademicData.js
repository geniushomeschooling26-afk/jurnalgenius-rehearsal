import { supabaseRest } from './supabase.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PROFILE_FIELDS = {
  nis: 40, className: 60, birthPlace: 100, birthDate: 'date',
  program: 120, guardianName: 160, guardianPhone: 40,
  guardianAddress: 1500, registeredOn: 'date',
};
const ATTITUDE_FIELDS = ['kerajinan','kesopanan','kedisiplinan','tanggungJawab','toleransi','komunikasi'];

export class AcademicDataError extends Error {
  constructor(code, message, status = 422) {
    super(message);
    this.name = 'AcademicDataError';
    this.code = code;
    this.status = status;
  }
}
function reject(code, message, status) { throw new AcademicDataError(code, message, status); }
export function assertStudentId(studentId) {
  const id = String(studentId || '');
  if (!UUID.test(id)) reject('STUDENT_ID_INVALID', 'ID siswa tidak valid.');
  return id;
}
export function assertMonth(month) {
  if (typeof month !== 'string' || !MONTH.test(month)) reject('MONTH_INVALID', 'Bulan harus YYYY-MM.');
  return month;
}
function assertVersion(value) {
  if (!Number.isSafeInteger(value) || value < 0) reject('VERSION_INVALID', 'Versi data tidak valid.');
  return value;
}
function readObject(body, exactKeys) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) reject('BODY_INVALID', 'Data tidak valid.');
  const keys = Object.keys(body);
  if (keys.length !== exactKeys.length || keys.some(k => !exactKeys.includes(k))) {
    reject('FIELDS_INVALID', 'Field data tidak cocok dengan formulir.');
  }
}
function readDate(raw, field) {
  if (raw === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) reject('DATE_INVALID', 'Tanggal ' + field + ' tidak valid.');
  const year = Number(raw.slice(0,4)), month = Number(raw.slice(5,7)), day = Number(raw.slice(8,10));
  const d = new Date(Date.UTC(year, month-1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth()+1 !== month || d.getUTCDate() !== day) {
    reject('DATE_INVALID', 'Tanggal ' + field + ' tidak valid.');
  }
  return raw;
}

export function validateProfile(body) {
  readObject(body, ['expectedVersion', ...Object.keys(PROFILE_FIELDS)]);
  const data = {};
  for (const [field, limit] of Object.entries(PROFILE_FIELDS)) {
    const raw = body[field];
    if (typeof raw !== 'string') reject('FIELD_INVALID', 'Field ' + field + ' harus teks.');
    const value = raw.trim();
    data[field] = limit === 'date' ? readDate(value, field) : value || null;
    if (typeof limit === 'number' && value.length > limit) {
      reject('FIELD_TOO_LONG', 'Field ' + field + ' terlalu panjang.');
    }
  }
  return { expectedVersion: assertVersion(body.expectedVersion), data };
}
export function validateAttitudes(body) {
  readObject(body, ['expectedVersion', ...ATTITUDE_FIELDS]);
  const grades = {};
  for (const field of ATTITUDE_FIELDS) {
    const value = body[field];
    if (typeof value !== 'string' || (value !== '' && !['A','B','C','D'].includes(value))) {
      reject('GRADE_INVALID', 'Nilai ' + field + ' tidak valid.');
    }
    grades[field] = value || null;
  }
  return { expectedVersion: assertVersion(body.expectedVersion), grades };
}

async function restRows(path) {
  const response = await supabaseRest(path, { method:'GET', timeoutMs:10000 });
  if (!response.ok) throw new Error('ACADEMIC_REST_FAILED_' + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('ACADEMIC_REST_INVALID');
  return rows;
}
async function mustExist(id) {
  const rows = await restRows('students?id=eq.' + encodeURIComponent(id) + '&select=id&limit=1');
  if (!rows[0]) reject('STUDENT_NOT_FOUND', 'Siswa tidak ditemukan.', 404);
}
function profileDto(row, id) {
  return {
    studentId:id, version:row?.version || 0,
    nis:row?.nis || '', className:row?.class_name || '',
    birthPlace:row?.birth_place || '', birthDate:row?.birth_date || '',
    program:row?.program || '', guardianName:row?.guardian_name || '',
    guardianPhone:row?.guardian_phone || '', guardianAddress:row?.guardian_address || '',
    registeredOn:row?.registered_on || '', updatedAt:row?.updated_at || null,
  };
}
function attitudeDto(row, studentId, month) {
  return {
    studentId, month, version:row?.version || 0,
    scaleVersion:row?.scale_version || 'draft-abcd-v1',
    kerajinan:row?.kerajinan || '',kesopanan:row?.kesopanan || '',
    kedisiplinan:row?.kedisiplinan || '',tanggungJawab:row?.tanggung_jawab || '',
    toleransi:row?.toleransi || '',komunikasi:row?.komunikasi || '',
    updatedAt:row?.updated_at || null,
  };
}
async function callWriteRpc(route, payload) {
  const response = await supabaseRest('rpc/' + route, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload), timeoutMs:10000,
  });
  if (!response.ok) throw new Error('ACADEMIC_RPC_FAILED_' + response.status);
  const data = await response.json();
  if (!data?.success) {
    const code = data?.code || 'ACADEMIC_WRITE_FAILED';
    const msg = {
      INVALID_INPUT:'Data formulir tidak valid.',
      STUDENT_NOT_FOUND:'Siswa tidak ditemukan.',
      FIELD_TOO_LONG:'Isian terlalu panjang.',
      INVALID_GRADE:'Nilai sikap tidak valid.',
      VERSION_CONFLICT:'Data sudah diubah dari perangkat lain. Muat ulang terlebih dahulu.',
    }[code] || 'Perubahan belum dapat disimpan.';
    reject(code, msg, code==='VERSION_CONFLICT'?409:code==='STUDENT_NOT_FOUND'?404:422);
  }
  return data.version;
}
export async function getAcademicProfile(rawId) {
  const id = assertStudentId(rawId);
  await mustExist(id);
  const rows = await restRows('student_academic_profiles?student_id=eq.' + encodeURIComponent(id) +
    '&select=' + encodeURIComponent('student_id,nis,class_name,birth_place,birth_date,program,guardian_name,guardian_phone,guardian_address,registered_on,version,updated_at') + '&limit=1');
  return profileDto(rows[0],id);
}
export async function saveAcademicProfile(rawId, body) {
  const id = assertStudentId(rawId);
  const { expectedVersion, data } = validateProfile(body);
  await callWriteRpc('admin_save_student_academic_profile',{
    p_student_id:id,p_expected_version:expectedVersion,p_data:data,
  });
  return getAcademicProfile(id);
}
export async function getMonthlyAttitude(rawId, rawMonth) {
  const studentId = assertStudentId(rawId), month = assertMonth(rawMonth);
  await mustExist(studentId);
  const rows = await restRows('student_monthly_attitudes?student_id=eq.' + encodeURIComponent(studentId) +
    '&report_month=eq.' + month + '-01&select=' +
    encodeURIComponent('student_id,report_month,kerajinan,kesopanan,kedisiplinan,tanggung_jawab,toleransi,komunikasi,scale_version,version,updated_at') + '&limit=1');
  return attitudeDto(rows[0],studentId,month);
}
export async function saveMonthlyAttitude(rawId, rawMonth, body) {
  const studentId = assertStudentId(rawId), month = assertMonth(rawMonth);
  const { expectedVersion, grades } = validateAttitudes(body);
  await callWriteRpc('admin_save_monthly_attitudes',{
    p_student_id:studentId,p_month:month+'-01',
    p_expected_version:expectedVersion,p_grades:grades,
  });
  return getMonthlyAttitude(studentId,month);
}
