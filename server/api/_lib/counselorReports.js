import { supabaseRest } from './supabase.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const REPORT_PAGE_SIZE = 100;

export class CounselorReportError extends Error {
  constructor(code, message, status = 422, details = undefined) {
    super(message);
    this.name = 'CounselorReportError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function invalid(message) {
  throw new CounselorReportError('VALIDATION_ERROR', message);
}

function validMonth(value) {
  const month = String(value || '');
  if (!MONTH.test(month)) invalid('Periode bulan tidak valid.');
  return month;
}

function validNotes(body) {
  if (typeof body?.behaviorDescription !== 'string' || typeof body?.followUpPlan !== 'string') {
    invalid('Deskripsi perilaku dan tindak lanjut harus berupa teks.');
  }
  const behaviorDescription = body.behaviorDescription.trim();
  const followUpPlan = body.followUpPlan.trim();
  if (behaviorDescription.length > 4000 || followUpPlan.length > 4000) {
    invalid('Maksimal 4.000 karakter untuk setiap catatan.');
  }
  return { behaviorDescription, followUpPlan };
}

function validVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1) invalid('Versi laporan tidak valid.');
  return value;
}

function mapReport(row) {
  return {
    id: row.id,
    studentId: row.student_id,
    month: String(row.report_month || '').slice(0, 7),
    behaviorDescription: row.behavior_description || '',
    followUpPlan: row.follow_up_plan || '',
    revisionNote: row.revision_note || '',
    status: row.status,
    version: row.version,
    updatedAt: row.updated_at,
  };
}

function statusForCode(code) {
  if (['REPORT_ALREADY_EXISTS', 'VERSION_CONFLICT', 'REPORT_LOCKED'].includes(code)) return 409;
  if (code === 'REPORT_NOT_FOUND') return 404;
  if (code === 'COUNSELOR_INACTIVE') return 403;
  return 422;
}

export function validateCounselorWrite(action, body = {}, reportId = '') {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('Isi laporan tidak valid.');
  if (action === 'create') {
    if (!UUID.test(String(body.studentId || ''))) invalid('ID siswa tidak valid.');
    return { studentId: body.studentId, month: validMonth(body.month) + '-01', ...validNotes(body) };
  }
  if (!UUID.test(String(reportId || ''))) invalid('ID laporan tidak valid.');
  const expectedVersion = validVersion(body.expectedVersion);
  if (action === 'edit') return { reportId, expectedVersion, ...validNotes(body) };
  if (action === 'submit') return { reportId, expectedVersion };
  invalid('Operasi laporan tidak dikenal.');
}

export async function listCounselorReports(teacherId, month, page = 1) {
  validMonth(month);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000) invalid('Halaman tidak valid.');
  const offset = (page - 1) * REPORT_PAGE_SIZE;
  const select = [
    'id','student_id','report_month','behavior_description','follow_up_plan',
    'revision_note','status','version','updated_at',
  ].join(',');
  const query = [
    'counselor_teacher_id=eq.' + encodeURIComponent(teacherId),
    'report_month=eq.' + encodeURIComponent(month + '-01'),
    'select=' + encodeURIComponent(select),
    'order=' + encodeURIComponent('updated_at.desc,id.asc'),
    'limit=' + REPORT_PAGE_SIZE,
    'offset=' + offset,
  ].join('&');
  const response = await supabaseRest('counselor_reports?' + query, { method: 'GET', timeoutMs: 10000 });
  if (!response.ok) throw new Error('COUNSELOR_REPORT_READ_' + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('COUNSELOR_REPORT_RESPONSE_INVALID');
  return { reports: rows.map(mapReport), page, hasMore: rows.length === REPORT_PAGE_SIZE };
}

// M-140 legacy actor-ID RPC retired; use the independently gated scoped candidate.
export async function writeCounselorReport(){
  throw new CounselorReportError('COUNSELOR_WRITES_BLOCKED','Penulisan legacy dinonaktifkan.',503);
}
