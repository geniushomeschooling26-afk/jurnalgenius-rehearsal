import { supabaseRest } from './supabase.js';

const PAGE_SIZE = 500;
const MAX_SESSIONS = 5000;

function relationOne(value) {
  if (Array.isArray(value)) return value[0] || null;
  return value || null;
}

function monthBounds(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  const start = `${year}-${String(monthNumber).padStart(2, '0')}-01`;
  const next = monthNumber === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(monthNumber + 1).padStart(2, '0')}-01`;
  return { start, next };
}

function mapSession(row) {
  const teacher = relationOne(row.teachers) || {};
  const subject = relationOne(row.subjects) || {};
  const studentRows = Array.isArray(row.journal_students) ? row.journal_students : [];
  const attendanceCount = (status) => studentRows.filter((item) => item.attendance === status).length;

  return {
    id: row.id,
    teacher: teacher.name || 'Pengajar tidak diketahui',
    date: row.journal_date || '',
    subject: subject.name || 'Mapel tidak diketahui',
    material: row.material || '',
    students: studentRows.length,
    hadir: attendanceCount('Hadir'),
    sakit: attendanceCount('Sakit'),
    izin: attendanceCount('Izin'),
    alpa: attendanceCount('Alpa'),
  };
}

async function readPage(month, offset) {
  const { start, next } = monthBounds(month);
  const select = [
    'id',
    'journal_date',
    'material',
    'created_at',
    'teachers(name)',
    'subjects(name)',
    'journal_students(attendance)',
  ].join(',');
  const query = [
    `journal_date=gte.${start}`,
    `journal_date=lt.${next}`,
    `select=${encodeURIComponent(select)}`,
    `order=${encodeURIComponent('journal_date.desc,created_at.desc')}`,
    `limit=${PAGE_SIZE}`,
    `offset=${offset}`,
  ].join('&');

  const response = await supabaseRest(`journals?${query}`, { method: 'GET', timeoutMs: 10000 });
  if (!response.ok) throw new Error(`ADMIN_RECAP_READ_${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

export async function getAdminRecapSessions(month) {
  const sessions = [];
  let offset = 0;

  while (sessions.length < MAX_SESSIONS) {
    const rows = await readPage(month, offset);
    sessions.push(...rows.map(mapSession));
    if (rows.length < PAGE_SIZE) return { sessions, truncated: false };
    offset += PAGE_SIZE;
  }

  return { sessions: sessions.slice(0, MAX_SESSIONS), truncated: true };
}
