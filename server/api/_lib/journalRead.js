import { supabaseRest } from './supabase.js';

function relationOne(value) {
  if (Array.isArray(value)) return value[0] || null;
  return value || null;
}

function historyTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function historyStudent(row) {
  const student = relationOne(row.students) || {};
  const status = row.attendance || 'Hadir';
  const present = status === 'Hadir';

  return {
    id: student.code || '',
    kategori: student.category || student.level || '',
    nama: student.name || '',
    kelas: student.level || '',
    status,
    hadir: present,
    keterangan: present ? '' : row.attendance_note || '',
    nilai: present && row.score != null ? String(row.score) : '',
    catatanAkademis: present ? row.academic_note || '' : '',
    catatanSikap: present ? row.attitude_note || '' : '',
  };
}

export function mapJournalToHistory(row) {
  const teacher = relationOne(row.teachers) || {};
  const subject = relationOne(row.subjects) || {};
  const students = (Array.isArray(row.journal_students) ? row.journal_students : [])
    .map(historyStudent)
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID', { sensitivity: 'base' }));
  const payload = {
    kakakPengajar: teacher.name || '',
    tanggal: row.journal_date || '',
    mataPelajaran: subject.name || '',
    materiPelajaran: row.material || '',
    sessionKey: row.session_key || '',
    operation: 'update',
    originalSessionKey: row.session_key || '',
    siswa: students,
  };

  return {
    journalId: row.id,
    sessionKey: row.session_key,
    kakak: teacher.name || '',
    tanggal: row.journal_date || '',
    mapel: subject.name || '',
    materi: row.material || '',
    siswaCount: students.length,
    hadirCount: students.filter((student) => student.status === 'Hadir').length,
    submittedAt: row.created_at || '',
    timestamp: row.created_at || '',
    time: historyTime(row.created_at),
    mode: 'sent',
    source: 'supabase',
    sheetSyncStatus: row.sheet_sync_status || 'pending',
    sheetSyncedAt: row.sheet_synced_at || null,
    sheetSyncError: row.sheet_sync_error || null,
    payload,
  };
}

export async function findTeacherByName(name) {
  const select = encodeURIComponent('id,name');
  const path = `teachers?name=eq.${encodeURIComponent(name)}&is_active=eq.true&select=${select}&limit=1`;
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error(`SUPABASE_TEACHER_READ_${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function getJournalHistoryByTeacher(name, limit = 20) {
  const teacher = await findTeacherByName(name);
  if (!teacher?.id) return [];

  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 500));
  const select = [
    'id',
    'session_key',
    'journal_date',
    'material',
    'created_at',
    'updated_at',
    'sheet_sync_status',
    'sheet_synced_at',
    'sheet_sync_error',
    'teachers(name)',
    'subjects(name)',
    'journal_students(attendance,attendance_note,score,academic_note,attitude_note,students(code,name,level,category))',
  ].join(',');
  const path = [
    `journals?teacher_id=eq.${encodeURIComponent(teacher.id)}`,
    `select=${encodeURIComponent(select)}`,
    `order=${encodeURIComponent('journal_date.desc,created_at.desc')}`,
    `limit=${safeLimit}`,
  ].join('&');

  const response = await supabaseRest(path, {
    method: 'GET',
    timeoutMs: safeLimit > 100 ? 15000 : 5000,
  });
  if (!response.ok) throw new Error(`SUPABASE_JOURNAL_READ_${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) return [];
  return rows.map(mapJournalToHistory);
}
