import { supabaseRest } from './supabase.js';

const STUDENT_SELECT = 'id,code,name,level,category,display_all,is_active,created_at,updated_at';
const LEVELS = new Set(['SD', 'SMP', 'SMA']);
const CATEGORIES = new Set(['SD', 'SMP', 'SMA', 'Independent']);
const CODE_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export class AdminStudentError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'AdminStudentError';
    this.code = code;
    this.status = status;
  }
}

function mapStudent(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    level: row.level,
    category: row.category,
    displayAll: Boolean(row.display_all),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function normalizeCode(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function validateStudentWrite(input) {
  const name = normalizeName(input?.name);
  const code = normalizeCode(input?.code);
  const level = String(input?.level || '').trim();
  const category = String(input?.category || '').trim();
  const displayAll = input?.displayAll;

  if (name.length < 2 || name.length > 100) {
    throw new AdminStudentError('STUDENT_NAME_INVALID', 'Nama siswa harus 2-100 karakter.', 422);
  }
  if (!code || !CODE_PATTERN.test(code)) {
    throw new AdminStudentError('STUDENT_CODE_INVALID', 'Kode siswa tidak valid.', 422);
  }
  if (!LEVELS.has(level)) {
    throw new AdminStudentError('STUDENT_LEVEL_INVALID', 'Jenjang siswa tidak valid.', 422);
  }
  if (!CATEGORIES.has(category)) {
    throw new AdminStudentError('STUDENT_CATEGORY_INVALID', 'Kategori siswa tidak valid.', 422);
  }
  if (category !== 'Independent' && level !== category) {
    throw new AdminStudentError('STUDENT_LEVEL_CATEGORY_MISMATCH', `Jenjang harus ${category} untuk kategori ${category}.`, 422);
  }
  if (typeof displayAll !== 'boolean') {
    throw new AdminStudentError('STUDENT_DISPLAY_ALL_INVALID', 'Pilihan Semua Siswa tidak valid.', 422);
  }

  return { name, code, level, category, display_all: displayAll };
}

async function parseRows(response, fallbackCode) {
  if (response.ok) {
    const rows = await response.json();
    return Array.isArray(rows) ? rows : [];
  }

  const payload = await response.json().catch(() => ({}));
  if (response.status === 409 || payload?.code === '23505') {
    throw new AdminStudentError('STUDENT_DUPLICATE', 'Kode sudah digunakan pada kategori yang sama.', 409);
  }
  if (payload?.code === '23514') {
    throw new AdminStudentError('STUDENT_CONSTRAINT_INVALID', 'Data siswa tidak memenuhi aturan database.', 422);
  }
  throw new Error(`${fallbackCode}_${response.status}`);
}

export async function listAdminStudents() {
  const response = await supabaseRest(`students?select=${encodeURIComponent(STUDENT_SELECT)}&order=name.asc`, { method: 'GET' });
  const rows = await parseRows(response, 'ADMIN_STUDENTS_READ');
  return rows.map(mapStudent);
}

// M-136: retain compatibility exports but never execute legacy source DML.
// Historical direct write implementations were removed from this candidate.
function retiredStudentWriter(){
  throw new AdminStudentError('STUDENT_WRITES_BLOCKED','Penulisan legacy siswa dinonaktifkan.',503);
}
export async function createAdminStudent(){return retiredStudentWriter();}
export async function updateAdminStudent(){return retiredStudentWriter();}
export async function setAdminStudentActive(){return retiredStudentWriter();}
