import { supabaseRest } from './supabase.js';
import {
  buildGasJournalPayload,
  getJournalForSheet,
  sendJournalToGas,
  updateSheetSyncState,
} from './journalSheetMirror.js';

const STALE_PENDING_MS = 2 * 60 * 1000;

function messageOf(error) {
  return String(error?.message || 'Unknown sync error').slice(0, 500);
}

function retryContext(row) {
  const operation = row?.sheet_sync_operation === 'update' ? 'update' : 'create';
  return {
    journalId: String(row?.id || '').trim(),
    operation,
    originalSessionKey: operation === 'update'
      ? String(row?.sheet_sync_original_session_key || row?.session_key || '').trim()
      : '',
  };
}

async function readCandidate(path) {
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error(`SYNC_CANDIDATE_READ_${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] || null : null;
}


export async function getSheetSyncContext(journalId) {
  const select = encodeURIComponent([
    'id', 'session_key', 'sheet_sync_operation', 'sheet_sync_original_session_key',
  ].join(','));
  const row = await readCandidate(
    `journals?id=eq.${encodeURIComponent(journalId)}&select=${select}&limit=1`,
  );
  return row ? retryContext(row) : null;
}

export async function findSheetSyncRetryCandidate() {
  const select = encodeURIComponent([
    'id', 'session_key', 'sheet_sync_status', 'sheet_sync_operation',
    'sheet_sync_original_session_key', 'created_at', 'updated_at',
  ].join(','));

  const failed = await readCandidate(
    `journals?sheet_sync_status=eq.failed&select=${select}&order=${encodeURIComponent('updated_at.asc')}&limit=1`,
  );
  if (failed) return retryContext(failed);

  const staleBefore = new Date(Date.now() - STALE_PENDING_MS).toISOString();
  const pending = await readCandidate(
    `journals?sheet_sync_status=eq.pending&created_at=lt.${encodeURIComponent(staleBefore)}&select=${select}&order=${encodeURIComponent('created_at.asc')}&limit=1`,
  );
  return pending ? retryContext(pending) : null;
}

export async function syncJournalToSheet(context) {
  const startedAt = Date.now();
  const attemptAt = new Date().toISOString();

  try {
    const journal = await getJournalForSheet(context.journalId);
    const payload = buildGasJournalPayload(journal, context);
    const gasResult = await sendJournalToGas(payload);

    await updateSheetSyncState(context.journalId, {
      sheet_sync_status: 'synced',
      sheet_synced_at: new Date().toISOString(),
      sheet_sync_error: null,
      sheet_sync_last_attempt_at: attemptAt,
      updated_at: new Date().toISOString(),
    });

    return {
      success: true,
      journalId: context.journalId,
      operation: context.operation,
      sheetSyncStatus: 'synced',
      duplicate: Boolean(gasResult?.duplicate),
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    const message = messageOf(error);
    try {
      await updateSheetSyncState(context.journalId, {
        sheet_sync_status: 'failed',
        sheet_sync_error: message,
        sheet_sync_last_attempt_at: attemptAt,
        updated_at: new Date().toISOString(),
      });
    } catch (stateError) {
      console.error('Unable to persist failed sheet sync state', {
        journalId: context.journalId,
        message: messageOf(stateError),
      });
    }

    const wrapped = new Error(message);
    wrapped.syncResult = {
      success: false,
      journalId: context.journalId,
      operation: context.operation,
      sheetSyncStatus: 'failed',
      durationMs: Date.now() - startedAt,
    };
    throw wrapped;
  }
}
