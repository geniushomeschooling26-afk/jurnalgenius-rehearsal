import { requireGasConfig, withGasApiSecret } from './gasConfig.js';
import { supabaseRest } from './supabase.js';

const GAS_TIMEOUT_MS = 30000;

function relationOne(value) {
  if (Array.isArray(value)) return value[0] || null;
  return value || null;
}

function gasStudent(row) {
  const student = relationOne(row.students) || {};
  const isPresent = row.attendance === 'Hadir';

  return {
    id: student.code || '',
    kategori: student.category || student.level || '',
    nama: student.name || '',
    kelas: student.level || '',
    hadir: isPresent,
    status: row.attendance,
    nilai: isPresent && row.score != null ? String(row.score) : '',
    catatanAkademis: isPresent ? row.academic_note || '' : '',
    catatanSikap: isPresent ? row.attitude_note || '' : '',
    keterangan: isPresent ? '' : row.attendance_note || '',
  };
}

export async function getJournalForSheet(journalId) {
  const select = [
    'id',
    'session_key',
    'journal_date',
    'material',
    'teachers(name)',
    'subjects(name)',
    'journal_students(attendance,attendance_note,score,academic_note,attitude_note,students(code,name,level,category))',
  ].join(',');

  const path = `journals?id=eq.${encodeURIComponent(journalId)}&select=${encodeURIComponent(select)}`;
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error(`SUPABASE_READ_${response.status}`);

  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('JOURNAL_NOT_FOUND');
  return rows[0];
}

export function buildGasJournalPayload(journal, options = {}) {
  const teacher = relationOne(journal.teachers);
  const subject = relationOne(journal.subjects);
  const students = Array.isArray(journal.journal_students) ? journal.journal_students : [];
  const operation = options.operation === 'update' ? 'update' : 'create';

  if (!teacher?.name || !subject?.name || !students.length) {
    throw new Error('JOURNAL_MIRROR_DATA_INCOMPLETE');
  }

  return {
    kakakPengajar: teacher.name,
    tanggal: journal.journal_date,
    mataPelajaran: subject.name,
    materiPelajaran: journal.material,
    sessionKey: journal.session_key,
    operation,
    originalSessionKey: operation === 'update'
      ? String(options.originalSessionKey || journal.session_key)
      : '',
    submittedFrom: 'Supabase Sheet Mirror',
    siswa: students.map(gasStudent),
  };
}

export async function sendJournalToGas(payload) {
  const { url: gasUrl, apiSecret } = requireGasConfig();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GAS_TIMEOUT_MS);

  try {
    const response = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(withGasApiSecret(payload, apiSecret)),
      redirect: 'follow',
      signal: controller.signal,
    });

    const text = await response.text();
    let result = null;
    try { result = text ? JSON.parse(text) : null; } catch {}

    if (!response.ok || result?.success === false) {
      if (result?.code === 'UNAUTHORIZED') throw new Error('GAS_AUTH_FAILED');
      if (result?.code === 'CONFIG_ERROR') throw new Error('GAS_CONFIG_ERROR');
      throw new Error(result?.message || `GAS_HTTP_${response.status}`);
    }

    return result || { success: true };
  } finally {
    clearTimeout(timer);
  }
}

export async function updateSheetSyncState(journalId, state) {
  const response = await supabaseRest(`journals?id=eq.${encodeURIComponent(journalId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(state),
  });

  if (!response.ok) throw new Error(`SYNC_STATE_UPDATE_${response.status}`);
}
