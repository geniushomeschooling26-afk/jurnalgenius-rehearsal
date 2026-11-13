import { supabaseRest } from './supabase.js';

const SUBJECT_SELECT = 'id,code,name,is_active,created_at,updated_at';
const CODE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class AdminSubjectError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'AdminSubjectError';
    this.code = code;
    this.status = status;
  }
}

function mapSubject(row) {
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
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function validateSubjectWrite(input) {
  const name = normalizeName(input?.name);
  const code = normalizeCode(input?.code);

  if (name.length < 2 || name.length > 100) {
    throw new AdminSubjectError('SUBJECT_NAME_INVALID', 'Nama mata pelajaran harus 2-100 karakter.', 422);
  }
  if (!code || !CODE_PATTERN.test(code)) {
    throw new AdminSubjectError('SUBJECT_CODE_INVALID', 'Kode mata pelajaran tidak valid.', 422);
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
    throw new AdminSubjectError('SUBJECT_DUPLICATE', 'Nama atau kode mata pelajaran sudah digunakan.', 409);
  }
  throw new Error(`${fallbackCode}_${response.status}`);
}

async function assertNoDuplicate(value, excludeId = '') {
  const response = await supabaseRest(`subjects?select=${encodeURIComponent('id,code,name')}&order=name.asc`, {
    method: 'GET',
  });
  const rows = await parseRows(response, 'ADMIN_SUBJECTS_DUPLICATE_READ');
  const nameKey = value.name.toLocaleLowerCase('id-ID');
  const codeKey = value.code.toLowerCase();

  const duplicate = rows.find((row) => row.id !== excludeId && (
    String(row.name || '').trim().toLocaleLowerCase('id-ID') === nameKey
    || String(row.code || '').trim().toLowerCase() === codeKey
  ));

  if (duplicate) {
    throw new AdminSubjectError('SUBJECT_DUPLICATE', 'Nama atau kode mata pelajaran sudah digunakan.', 409);
  }
}

export async function listAdminSubjects() {
  const response = await supabaseRest(`subjects?select=${encodeURIComponent(SUBJECT_SELECT)}&order=name.asc`, {
    method: 'GET',
  });
  const rows = await parseRows(response, 'ADMIN_SUBJECTS_READ');
  return rows.map(mapSubject);
}

export async function createAdminSubject(input) {
  const value = validateSubjectWrite(input);
  await assertNoDuplicate(value);

  const response = await supabaseRest(`subjects?select=${encodeURIComponent(SUBJECT_SELECT)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ ...value, is_active: true }),
  });
  const rows = await parseRows(response, 'ADMIN_SUBJECT_CREATE');
  if (!rows[0]) throw new Error('ADMIN_SUBJECT_CREATE_EMPTY');
  return mapSubject(rows[0]);
}

export async function updateAdminSubject(id, input) {
  const value = validateSubjectWrite(input);
  await assertNoDuplicate(value, id);

  const response = await supabaseRest(`subjects?id=eq.${encodeURIComponent(id)}&select=${encodeURIComponent(SUBJECT_SELECT)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ ...value, updated_at: new Date().toISOString() }),
  });
  const rows = await parseRows(response, 'ADMIN_SUBJECT_UPDATE');
  if (!rows[0]) throw new AdminSubjectError('SUBJECT_NOT_FOUND', 'Mata pelajaran tidak ditemukan.', 404);
  return mapSubject(rows[0]);
}

export async function setAdminSubjectActive(id, isActive) {
  if (typeof isActive !== 'boolean') {
    throw new AdminSubjectError('SUBJECT_STATUS_INVALID', 'Status mata pelajaran tidak valid.', 422);
  }

  const response = await supabaseRest(`subjects?id=eq.${encodeURIComponent(id)}&select=${encodeURIComponent(SUBJECT_SELECT)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ is_active: isActive, updated_at: new Date().toISOString() }),
  });
  const rows = await parseRows(response, 'ADMIN_SUBJECT_STATUS_UPDATE');
  if (!rows[0]) throw new AdminSubjectError('SUBJECT_NOT_FOUND', 'Mata pelajaran tidak ditemukan.', 404);
  return mapSubject(rows[0]);
}
