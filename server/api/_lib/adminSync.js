import { getGasConfig } from './gasConfig.js';
import { supabaseRest } from './supabase.js';

const ISSUE_LIMIT = 100;

function countFromRange(value) {
  const count = Number(String(value || '').split('/')[1]);
  return Number.isFinite(count) ? count : 0;
}

function relationOne(value) {
  if (Array.isArray(value)) return value[0] || null;
  return value || null;
}

async function countStatus(status) {
  const response = await supabaseRest(
    `journals?sheet_sync_status=eq.${encodeURIComponent(status)}&select=id`,
    { method: 'GET', headers: { Prefer: 'count=exact', Range: '0-0' } },
  );
  if (!response.ok) throw new Error(`ADMIN_SYNC_COUNT_${status}_${response.status}`);
  return countFromRange(response.headers.get('content-range'));
}

async function listIssues() {
  const select = encodeURIComponent([
    'id', 'session_key', 'journal_date', 'material', 'sheet_sync_status',
    'sheet_sync_error', 'sheet_sync_last_attempt_at', 'updated_at', 'teachers(name)',
  ].join(','));
  const path = [
    `journals?sheet_sync_status=in.${encodeURIComponent('(pending,failed)')}`,
    `select=${select}`,
    `order=${encodeURIComponent('updated_at.desc')}`,
    `limit=${ISSUE_LIMIT}`,
  ].join('&');
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error(`ADMIN_SYNC_ISSUES_${response.status}`);
  const rows = await response.json();

  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      id: row.id,
      sessionKey: row.session_key,
      date: row.journal_date,
      teacher: relationOne(row.teachers)?.name || 'Pengajar tidak diketahui',
      material: row.material || '—',
      status: row.sheet_sync_status,
      error: row.sheet_sync_error || null,
      lastAttemptAt: row.sheet_sync_last_attempt_at || null,
      updatedAt: row.updated_at,
    }))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'failed' ? -1 : 1;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
}

export function sheetMirrorConfigured() {
  return getGasConfig().configured;
}

export async function getAdminSyncOverview() {
  const [synced, pending, failed, issues] = await Promise.all([
    countStatus('synced'),
    countStatus('pending'),
    countStatus('failed'),
    listIssues(),
  ]);

  return {
    configured: sheetMirrorConfigured(),
    synced,
    pending,
    failed,
    issues,
    truncated: pending + failed > issues.length,
  };
}

export async function getAdminRetryContext(journalId) {
  const select = encodeURIComponent([
    'id', 'session_key', 'sheet_sync_status', 'sheet_sync_operation',
    'sheet_sync_original_session_key',
  ].join(','));
  const response = await supabaseRest(
    `journals?id=eq.${encodeURIComponent(journalId)}&select=${select}&limit=1`,
    { method: 'GET' },
  );
  if (!response.ok) throw new Error(`ADMIN_SYNC_RETRY_READ_${response.status}`);
  const rows = await response.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return { state: 'missing', context: null };
  if (!['pending', 'failed'].includes(row.sheet_sync_status)) {
    return { state: 'not_retryable', context: null };
  }

  const operation = row.sheet_sync_operation === 'update' ? 'update' : 'create';
  return {
    state: 'retryable',
    context: {
      journalId: row.id,
      operation,
      originalSessionKey: operation === 'update'
        ? String(row.sheet_sync_original_session_key || row.session_key || '').trim()
        : '',
    },
  };
}
