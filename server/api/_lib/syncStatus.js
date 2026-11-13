import { findTeacherByName } from './journalRead.js';
import { supabaseRest } from './supabase.js';

function countFromRange(value) {
  const total = String(value || '').split('/')[1];
  const count = Number(total);
  return Number.isFinite(count) ? count : 0;
}

async function countStatus(teacherId, status) {
  const path = `journals?teacher_id=eq.${encodeURIComponent(teacherId)}&sheet_sync_status=eq.${status}&select=id`;
  const response = await supabaseRest(path, {
    method: 'GET',
    headers: { Prefer: 'count=exact', Range: '0-0' },
  });
  if (!response.ok) throw new Error(`SYNC_STATUS_COUNT_${response.status}`);
  return countFromRange(response.headers.get('content-range'));
}

export async function getSyncStatusByTeacher(name) {
  const teacher = await findTeacherByName(name);
  if (!teacher?.id) return { synced: 0, pending: 0, failed: 0, issues: [] };

  const [synced, pending, failed] = await Promise.all([
    countStatus(teacher.id, 'synced'),
    countStatus(teacher.id, 'pending'),
    countStatus(teacher.id, 'failed'),
  ]);

  const select = encodeURIComponent([
    'id', 'session_key', 'journal_date', 'material', 'sheet_sync_status',
    'sheet_sync_error', 'sheet_sync_last_attempt_at', 'updated_at',
  ].join(','));
  const path = [
    `journals?teacher_id=eq.${encodeURIComponent(teacher.id)}`,
    `sheet_sync_status=in.${encodeURIComponent('(pending,failed)')}`,
    `select=${select}`,
    `order=${encodeURIComponent('updated_at.desc')}`,
    'limit=20',
  ].join('&');
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error(`SYNC_STATUS_READ_${response.status}`);
  const rows = await response.json();

  return {
    synced,
    pending,
    failed,
    issues: (Array.isArray(rows) ? rows : []).map((row) => ({
      journalId: row.id,
      sessionKey: row.session_key,
      tanggal: row.journal_date,
      materi: row.material,
      status: row.sheet_sync_status,
      error: row.sheet_sync_error || null,
      lastAttemptAt: row.sheet_sync_last_attempt_at || null,
      updatedAt: row.updated_at,
    })),
  };
}
