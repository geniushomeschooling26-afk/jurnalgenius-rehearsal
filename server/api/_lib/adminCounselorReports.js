import { supabaseRest } from './supabase.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const REVIEW_STATES = new Set(['submitted','revision_requested','verified']);
const PAGE_SIZE = 50;

export class AdminCounselorError extends Error {
  constructor(code, message, status = 422, details) {
    super(message);
    this.name = 'AdminCounselorError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function invalid(message) {
  throw new AdminCounselorError('VALIDATION_ERROR', message);
}

function parseListFilters({ month, status = 'all', page = '1' } = {}) {
  if (typeof month !== 'string' || !MONTH.test(month)) invalid('Bulan harus berformat YYYY-MM.');
  if (typeof status !== 'string' || (status !== 'all' && !REVIEW_STATES.has(status))) invalid('Filter status tidak valid.');
  const numberPage = Number(page);
  if (!Number.isSafeInteger(numberPage) || numberPage < 1 || numberPage > 1000) invalid('Halaman tidak valid.');
  return { month, status, page: numberPage };
}

async function selectRows(path) {
  const response = await supabaseRest(path, { method: 'GET', timeoutMs: 10000 });
  if (!response.ok) throw new Error('ADMIN_COUNSELOR_READ_' + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('ADMIN_COUNSELOR_RESPONSE_INVALID');
  return rows;
}

async function linkedNames(table, ids, fields) {
  const unique = [...new Set(ids.filter(id => UUID.test(String(id))))];
  if (!unique.length) return new Map();
  const path = table + '?id=in.(' + unique.join(',') + ')&select=' + encodeURIComponent(fields);
  const rows = await selectRows(path);
  return new Map(rows.map(row => [row.id, row]));
}

export async function listAdminCounselorReports(filters) {
  const { month, status, page } = parseListFilters(filters);
  const query = [
    'report_month=eq.' + month + '-01',
    status === 'all' ? 'status=in.(submitted,revision_requested,verified)' : 'status=eq.' + status,
    'select=' + encodeURIComponent('id,student_id,counselor_teacher_id,report_month,behavior_description,follow_up_plan,revision_note,status,version,updated_at,verified_at'),
    'order=' + encodeURIComponent('updated_at.desc,id.asc'),
    'limit=' + (PAGE_SIZE + 1),
    'offset=' + ((page - 1) * PAGE_SIZE),
  ].join('&');
  const records = await selectRows('counselor_reports?' + query);
  const pageRecords = records.slice(0, PAGE_SIZE);
  const [students, teachers] = await Promise.all([
    linkedNames('students', pageRecords.map(report => report.student_id), 'id,name,code,level'),
    linkedNames('teachers', pageRecords.map(report => report.counselor_teacher_id), 'id,name'),
  ]);
  return {
    reports: pageRecords.map(report => ({
      id: report.id,
      studentId: report.student_id,
      studentName: students.get(report.student_id)?.name || 'Siswa tidak ditemukan',
      studentCode: students.get(report.student_id)?.code || '',
      studentLevel: students.get(report.student_id)?.level || '',
      counselorName: teachers.get(report.counselor_teacher_id)?.name || 'Konselor tidak ditemukan',
      month: String(report.report_month).slice(0, 7),
      behaviorDescription: report.behavior_description,
      followUpPlan: report.follow_up_plan,
      revisionNote: report.revision_note,
      status: report.status,
      version: report.version,
      updatedAt: report.updated_at,
      verifiedAt: report.verified_at,
    })),
    page,
    hasMore: records.length > PAGE_SIZE,
  };
}

export function validateReviewInput(reportId, body) {
  if (!UUID.test(String(reportId || ''))) invalid('ID laporan tidak valid.');
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('Data keputusan tidak valid.');
  const { action, expectedVersion } = body;
  if (!['verify', 'request_revision'].includes(action)) invalid('Keputusan harus Verifikasi atau Minta Revisi.');
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) invalid('Versi laporan tidak valid.');
  const revisionNote = body.revisionNote === undefined ? '' : body.revisionNote;
  if (typeof revisionNote !== 'string' || revisionNote.trim().length > 2000) invalid('Catatan revisi maksimal 2000 karakter.');
  if (action === 'request_revision' && !revisionNote.trim()) invalid('Alasan revisi wajib diisi.');
  return { reportId, action, expectedVersion, revisionNote: action === 'request_revision' ? revisionNote.trim() : '' };
}

// M-140 legacy approval/revision route is retired. Historical verified rows remain readable.
export async function reviewAdminCounselorReport(){
  throw new AdminCounselorError('COUNSELOR_REVIEW_RETIRED','Review admin lama telah dinonaktifkan.',410);
}
