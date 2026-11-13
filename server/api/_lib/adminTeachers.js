import { supabaseRest } from './supabase.js';

const TEACHER_SELECT = 'id,code,name,is_active,created_at,updated_at';
const CODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class AdminTeacherError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'AdminTeacherError';
    this.code = code;
    this.status = status;
  }
}

function mapTeacher(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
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
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function validateTeacherWrite(input) {
  const name = normalizeName(input?.name);
  const code = normalizeCode(input?.code);

  if (name.length < 3 || name.length > 80) {
    throw new AdminTeacherError('TEACHER_NAME_INVALID', 'Nama pengajar harus 3-80 karakter.', 422);
  }
  if (!code || !CODE_PATTERN.test(code)) {
    throw new AdminTeacherError('TEACHER_CODE_INVALID', 'Kode pengajar tidak valid.', 422);
  }

  return { name, code };
}

async function parseRows(response, fallbackCode) {
  if (response.ok) {
    const rows = await response.json();
    return Array.isArray(rows) ? rows : [];
  }

  const payload = await response.json().catch(() => ({}));
  if (response.status === 409 || payload?.code === '23505') {
    throw new AdminTeacherError('TEACHER_DUPLICATE', 'Nama atau kode pengajar sudah digunakan.', 409);
  }
  throw new Error(`${fallbackCode}_${response.status}`);
}

async function assertNoDuplicate(value, excludeId = '') {
  const response = await supabaseRest(`teachers?select=${encodeURIComponent('id,code,name')}&order=name.asc`, {
    method: 'GET',
  });
  const rows = await parseRows(response, 'ADMIN_TEACHERS_DUPLICATE_READ');
  const nameKey = value.name.toLocaleLowerCase('id-ID');
  const codeKey = value.code.toLowerCase();

  const duplicate = rows.find((row) => row.id !== excludeId && (
    String(row.name || '').trim().toLocaleLowerCase('id-ID') === nameKey
    || String(row.code || '').trim().toLowerCase() === codeKey
  ));

  if (duplicate) {
    throw new AdminTeacherError('TEACHER_DUPLICATE', 'Nama atau kode pengajar sudah digunakan.', 409);
  }
}

export async function listAdminTeachers() {
  const response = await supabaseRest(`teachers?select=${encodeURIComponent(TEACHER_SELECT)}&order=name.asc`, {
    method: 'GET',
  });
  const rows = await parseRows(response, 'ADMIN_TEACHERS_READ');
  return rows.map(mapTeacher);
}

export async function createAdminTeacher(input) {
  const value = validateTeacherWrite(input);
  await assertNoDuplicate(value);

  const response = await supabaseRest(`teachers?select=${encodeURIComponent(TEACHER_SELECT)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ ...value, is_active: true }),
  });
  const rows = await parseRows(response, 'ADMIN_TEACHER_CREATE');
  if (!rows[0]) throw new Error('ADMIN_TEACHER_CREATE_EMPTY');
  return mapTeacher(rows[0]);
}

export async function updateAdminTeacher(id, input) {
  const value = validateTeacherWrite(input);
  await assertNoDuplicate(value, id);

  const response = await supabaseRest(`teachers?id=eq.${encodeURIComponent(id)}&select=${encodeURIComponent(TEACHER_SELECT)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ ...value, updated_at: new Date().toISOString() }),
  });
  const rows = await parseRows(response, 'ADMIN_TEACHER_UPDATE');
  if (!rows[0]) throw new AdminTeacherError('TEACHER_NOT_FOUND', 'Pengajar tidak ditemukan.', 404);
  return mapTeacher(rows[0]);
}

export async function setAdminTeacherActive(id, isActive) {
  if (typeof isActive !== 'boolean') {
    throw new AdminTeacherError('TEACHER_STATUS_INVALID', 'Status pengajar tidak valid.', 422);
  }

  const response = await supabaseRest(`teachers?id=eq.${encodeURIComponent(id)}&select=${encodeURIComponent(TEACHER_SELECT)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ is_active: isActive, updated_at: new Date().toISOString() }),
  });
  const rows = await parseRows(response, 'ADMIN_TEACHER_STATUS_UPDATE');
  if (!rows[0]) throw new AdminTeacherError('TEACHER_NOT_FOUND', 'Pengajar tidak ditemukan.', 404);
  return mapTeacher(rows[0]);
}
