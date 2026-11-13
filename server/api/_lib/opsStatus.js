import { supabaseRest } from './supabase.js';

function countFromRange(value) {
  const total = String(value || '').split('/')[1];
  const count = Number(total);
  return Number.isFinite(count) ? count : 0;
}

async function countJournalsByStatus(status) {
  const response = await supabaseRest(
    `journals?sheet_sync_status=eq.${encodeURIComponent(status)}&select=id`,
    { method: 'GET', headers: { Prefer: 'count=exact', Range: '0-0' } },
  );
  if (!response.ok) throw new Error(`OPS_SYNC_COUNT_${response.status}`);
  return countFromRange(response.headers.get('content-range'));
}

export async function getOperationalSyncCounts() {
  const [pending, failed] = await Promise.all([
    countJournalsByStatus('pending'),
    countJournalsByStatus('failed'),
  ]);
  return { pending, failed };
}
